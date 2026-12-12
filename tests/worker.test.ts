import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import app from '../worker';
import { sign } from 'hono/jwt';
import type { Env } from '../worker/env';
import { PRE_ASSESSMENT_QUESTIONS, POST_ASSESSMENT_QUESTIONS } from '../shared/workshopContent';

// Execute the same route SQL and migrations on isolated SQLite, including transactional D1.batch semantics.
let sqlite: DatabaseSync;
let env: Env;
class Query {
  constructor(readonly sql: string, readonly values: SQLInputValue[] = []) {}
  bind(...values: SQLInputValue[]) { return new Query(this.sql, values); }
  execute(method: 'run' | 'all' | 'get') {
    let highestIndex = 0;
    const values: SQLInputValue[] = [];
    const sql = this.sql.replace(/\?(\d*)/g, (_, index) => {
      const position = index ? Number(index) : highestIndex + 1;
      highestIndex = Math.max(highestIndex, position);
      values.push(this.values[position - 1]);
      return '?';
    });
    return sqlite.prepare(sql)[method](...values);
  }
  first() { return this.execute('get') ?? null; }
  all() { return { results: this.execute('all') }; }
  run() { return { meta: this.execute('run') }; }
}
beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  for (const file of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync('migrations/' + file, 'utf8'));
  }
  sqlite.prepare("UPDATE schools SET session_date = '2026-12-01', presenter_pin = 'test-session-pin' WHERE slug = 'taif-21'").run();
  env = { DB: {
    prepare: (sql: string) => new Query(sql),
    batch: (queries: Query[]) => {
      sqlite.exec('BEGIN');
      try {
        const results = queries.map(q => q.run());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    }
  } as unknown as D1Database };
});
afterEach(() => { sqlite.close(); vi.unstubAllGlobals(); });

async function call(path: string, method = 'GET', data?: unknown, pin?: string) {
  return app.request('/api/' + path, {
    method, headers: { ...(pin ? { 'x-presenter-pin': pin } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) },
    body: data === undefined ? undefined : JSON.stringify(data),
  }, env);
}
async function join(slug = 'taif-21') {
  const res = await call('schools/' + slug + '/join', 'POST', { displayName: 'مشاركة تجريبية' });
  expect(res.status).toBe(201);
  const { participant } = await res.json() as { participant: { id: string; recovery_token: string } };
  return { id: participant.id, path: 'participant/' + participant.recovery_token };
}
const answers = (type: 'pre' | 'post') => Object.fromEntries(
  (type === 'pre' ? PRE_ASSESSMENT_QUESTIONS : POST_ASSESSMENT_QUESTIONS).map(q => [q.id, q.correctKey])
);
const presenter = 'presenter/taif-21/';
const pin = 'test-session-pin';

describe('Workshop API on a fresh migrated database', () => {
  it('returns an existing certificate unchanged after a live reset and a future session date', async () => {
    const { id, path } = await join();
    await call(presenter + 'participants/' + id, 'PATCH', { attendanceStatus: 'confirmed' }, pin);
    const other = await join();
    await call(presenter + 'participants/' + other.id, 'PATCH', { attendanceStatus: 'confirmed' }, pin);
    const first = (await (await call(path + '/certificate', 'POST')).json() as any).certificate;
    await call(presenter + 'settings', 'PATCH', { mode: 'live', active_stage: 'warmup' }, pin);
    expect((await call(other.path + '/certificate', 'POST')).status).toBe(409);
    expect((await call(path + '/satisfaction', 'POST', {rating: 5})).status).toBe(409);
    expect(first.session_snapshot.session_date).toBe('2026-12-01');
    await call(presenter + 'settings', 'PATCH', { session_date: '2999-01-01', mode: 'live', active_stage: 'warmup' }, pin);
    const resume = await (await call(path)).json() as any;
    expect(resume.school).toMatchObject({ session_date: '2999-01-01', mode: 'live', active_stage: 'warmup' });
    expect(resume.certificate).toEqual(first);
    const again = await call(path + '/certificate', 'POST');
    expect(again.status).toBe(200);
    expect((await again.json() as any).certificate).toEqual(first);
    const overview = await (await call(presenter + 'overview', 'GET', undefined, pin)).json() as any;
    expect(overview.roster.find((row: any) => row.id === id).certificate).toEqual(first);
    expect((await call(presenter + 'overview')).ok).toBe(false);
    expect((await (await call('verify/' + first.verify_code)).json() as any).valid).toBe(true);
  });
  it('accepts one official attempt per type, counts a post-first pre as late, and matches CSV with the roster', async () => {
    const { path } = await join();
    const exam = (type: 'pre' | 'post') => call(path + '/assessment', 'POST', { attemptType: type, answers: answers(type) });
    await Promise.all([exam('post'), exam('post')]);
    expect((await exam('pre')).status).toBe(201);
    expect((await exam('pre')).status).toBe(200);
    const overview = await call(presenter + 'overview', 'GET', undefined, pin);
    const report = await overview.json() as any;
    expect(report.impact).toMatchObject({ matchedPairsCount: 0, latePreExcludedCount: 1, postCount: 1 });
    expect(report.roster[0].post.score).toBe(4);
    const csv = await call(presenter + 'export.csv', 'GET', undefined, pin);
    expect(await csv.text()).toContain('"4","متأخر (مستبعد)","4",""');
    const regional = await call(presenter + 'export.csv?delimiter=semicolon', 'GET', undefined, pin);
    const regionalText = await regional.text();
    expect(regionalText).toContain('"اسم المشاركة";"حالة الحضور"');
    expect(regionalText).toContain('"4";"متأخر (مستبعد)";"4";""');
  });
  it('retains the newer station revision and stores a deliberate zero in weekly follow-up', async () => {
    const { id, path } = await join();
    const product = { data: { goalStatement: 'تصنف الطالبة أربع جمل', evidenceTask: 'بطاقة خروج فردية' },
      selfCheck: { observable: true, individual: true }, status: 'saved', expectedRevision: 0 };
    expect((await call(path + '/station/goal', 'PUT', product)).status).toBe(200);
    expect((await call(path + '/station/goal', 'PUT', { ...product, expectedRevision: 1 })).status).toBe(200);
    expect((await call(path + '/station/goal', 'PUT', product)).status).toBe(409);
    const observation = { applicationsCount: '٠', observation: 'لم أطبق بعد' };
    expect((await call(path + '/followup', 'POST', observation)).status).toBe(409);
    const planned = await call(path + '/station/week_plan', 'PUT', { status: 'saved',
      data: { practice: 'بطاقة خروج', scheduleAndCount: 'حصتان يوم الأحد', indicator: 'حل صحيح', baselineNote: '' } });
    expect(planned.status).toBe(200);
    expect((await planned.json() as any).bundle.followupAvailableOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await call(path + '/followup', 'POST', observation)).status).toBe(409);
    sqlite.prepare("INSERT INTO weekly_followups(id, participant_id, school_id, applications_count, observation) VALUES ('legacy',?,'school-taif-21',0,'مسودة مبكرة')").run(id);
    const early = await (await call(path)).json() as any;
    expect(early.followup).toBeNull();
    expect(early.followupDraft.observation).toBe('مسودة مبكرة');
    expect((await (await call(presenter + 'overview','GET',undefined,pin)).json() as any).followupsCount).toBe(0);
    sqlite.exec("UPDATE weekly_followup_windows SET available_on=date('now','-1 day')");
    const followup = await call(path + '/followup', 'POST', { applicationsCount: '٠', observation: '', barrier: 'تأجلت الحصة' });
    expect((await followup.json() as any).bundle.followup.applications_count).toBe(0);
  });
  it('checks live stage and school availability when a participant resumes', async () => {
    const { path } = await join();
    await call(presenter + 'settings', 'PATCH', { mode: 'live', active_stage: 'pre' }, pin);
    expect((await call(path + '/assessment','POST',{ attemptType: 'post', answers: answers('post') })).status).toBe(409);
    expect((await call(path + '/assessment','POST',{ attemptType: 'pre', answers: answers('pre') })).status).toBe(201);
    sqlite.exec("UPDATE schools SET is_active=0 WHERE slug='taif-21'");
    expect((await call(path + '/satisfaction', 'POST', { rating: 5 })).status).toBe(410);
    expect([404,410]).toContain((await call(path)).status);
  });
  it('requires presenter confirmation and preserves the certificate date, corrected name and revocation', async () => {
    const { id, path } = await join();
    expect((await call(path + '/certificate','POST')).status).toBe(403);
    expect((await call(presenter + 'execution-proof','POST',undefined,pin)).status).toBe(409);
    await call(presenter + 'participants/' + id, 'PATCH', { attendanceStatus: 'confirmed' }, pin);
    await call(presenter + 'settings', 'PATCH', { session_date: '2999-12-01' }, pin);
    expect((await call(path + '/certificate','POST')).status).toBe(409);
    expect((await call(presenter + 'execution-proof','POST',undefined,pin)).status).toBe(409);
    await call(presenter + 'settings', 'PATCH', { session_date: '2026-12-01' }, pin);
    const issue = await call(path + '/certificate', 'POST');
    expect(issue.status).toBe(201);
    const original = (await issue.json() as any).certificate;
    await call(presenter + 'settings', 'PATCH', { session_date: '2026-12-09' }, pin);
    const rename = await call(path + '/profile', 'PATCH', { displayName: 'اسم مصحح' });
    const corrected = (await rename.json() as any).certificate;
    expect(corrected).toMatchObject({ recipient_name: 'اسم مصحح', version: 2 });
    expect((await (await call('verify/' + original.verify_code)).json() as any).valid).toBe(false);
    expect((await (await call('verify/' + corrected.verify_code)).json() as any).certificate.session_date).toBe('2026-12-01');
    expect((await call(presenter + 'certificates/' + corrected.id + '/revoke', 'POST', { reason: 'مراجعة' }, pin)).status).toBe(200);
    expect((await call(path + '/certificate','POST')).status).toBe(409);
    expect((await (await call(presenter + 'bulk-certificates','POST',undefined,pin)).json() as any).issuedCount).toBe(0);
  });
  it('enforces manual issue, immutable proof and withdrawal on attendance change', async () => {
    const { id, path } = await join();
    await call(presenter + 'settings','PATCH',{ cert_policy: 'manual' },pin);
    await call(presenter + 'participants/' + id,'PATCH',{ attendanceStatus: 'confirmed' },pin);
    expect((await call(path + '/certificate','POST')).status).toBe(403);
    expect((await call(presenter + 'bulk-certificates','POST',undefined,pin)).status).toBe(200);
    const cert = (await (await call(path)).json() as any).certificate;
    const proof = (await (await call(presenter + 'execution-proof','POST',undefined,pin)).json() as any).executionProof;
    expect(proof.approved_attendance_count).toBe(1);
    await call(presenter + 'participants/' + id,'PATCH',{ attendanceStatus: 'absent' },pin);
    expect((await (await call('verify/' + cert.verify_code)).json() as any).valid).toBe(false);
    expect((await (await call('verify/' + proof.verify_code)).json() as any).certificate.approved_attendance_count).toBe(1);
  });
  it('uses isolated synthetic Google identities for owner provisioning, participant resume, and school deactivation', async () => {
    env.OWNER_EMAIL = 'owner@example.test';
    env.OWNER_SESSION_SECRET = 'a-dedicated-local-test-signing-key-with-entropy';
    env.GOOGLE_CLIENT_ID = 'fixture-client';
    const pair = await crypto.subtle.generateKey({
      name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256',
    }, true, ['sign', 'verify']);
    const privateKey = { ...await crypto.subtle.exportKey('jwk', pair.privateKey), kid: 'test-only-key', alg: 'RS256' as const };
    const publicKey = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'test-only-key', alg: 'RS256' };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      expect(url).toBe('https://www.googleapis.com/oauth2/v3/certs');
      return Response.json({ keys: [publicKey] });
    }));
    const tokenFor = (email: string, overrides: Record<string, unknown> = {}) => sign({
      iss: 'https://accounts.google.com', exp: Math.floor(Date.now()/1000) + 180,
      aud: 'fixture-client', sub: 'sub-' + email, email, email_verified: true, hd: 'example.test', name: 'اسم تجريبي',
      ...overrides,
    }, privateKey, 'RS256');
    for (const claims of [{ aud: 'other-client' }, { exp: 1 }, { iss: 'other-issuer' }, { sub: '' }, { email_verified: false }]) {
      expect((await call('auth/google-owner','POST', { credential: await tokenFor(env.OWNER_EMAIL, claims) })).status).toBe(401);
    }
    const auth = await call('auth/google-owner', 'POST', { credential: await tokenFor(env.OWNER_EMAIL) });
    const token = (await auth.json() as any).token;
    const manage = (path: string, method: string, body?: object) => app.request('/api/owner/' + path, {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body)
    }, env);
    expect((await manage('me', 'GET')).status).toBe(200);
    const added = await manage('schools', 'POST', { school_name: 'مدرسة تجريبية', presenter_name: 'ميسرة تجريبية', slug: 'synthetic-school' });
    expect(added.status).toBe(201);
    const school = (await added.json() as any).school;
    expect(school.cert_policy).toBe('manual');
    expect(school.presenter_pin.length).toBeGreaterThanOrEqual(6);
    const presenterCredential = await tokenFor('presenter@example.test');
    await manage('schools/' + school.id, 'PATCH', { presenter_email: 'presenter@example.test' });
    const presenterLogin = await call('auth/google-presenter/synthetic-school', 'POST', { credential: presenterCredential });
    const presenterSession = (await presenterLogin.json() as any).pin;
    expect(presenterSession).not.toBe(school.presenter_pin);
    expect((await call('presenter/synthetic-school/overview', 'GET', undefined, presenterSession)).status).toBe(200);
    await manage('schools/' + school.id, 'PATCH', { presenter_email: '' });
    expect((await call('presenter/synthetic-school/overview', 'GET', undefined, presenterSession)).status).toBe(401);
    const participantCredential = await tokenFor('participant@example.test');
    const enter = () => call('schools/synthetic-school/join-google', 'POST', { credential: participantCredential });
    const [a, b] = await Promise.all([enter(), enter()]);
    const first = (await a.json() as any).participant;
    expect((await b.json() as any).participant.id).toBe(first.id);
    const resume = () => app.request('/api/participant/me', { headers: { 'x-participant-token': first.recovery_token } }, env);
    expect((await resume()).status).toBe(200);
    expect((await (await call('schools/synthetic-school')).json() as any).school).not.toHaveProperty('presenter_pin');
    expect((await call('auth/google-owner','POST',{ credential: participantCredential })).status).toBe(403);
    expect((await manage('schools/' + school.id, 'PATCH', { is_active: 0 })).status).toBe(200);
    expect((await call('schools/synthetic-school')).status).toBe(410);
    expect([404, 410]).toContain((await resume()).status);
    expect((await manage('schools/' + school.id, 'DELETE')).status).toBe(200);
  }, 30000);
  it('accepts empty command bodies from browser transports declaring JSON', async () => {
    const { id } = await join();
    const browserCommand = (action: string, method: string) => app.request('/api/' + presenter + action, {
      method, headers: { 'x-presenter-pin': pin, 'content-type': 'application/json' }, body: '',
    }, env);
    expect((await browserCommand('bulk-attendance','POST')).status).toBe(200);
    expect((await browserCommand('bulk-certificates','POST')).status).toBe(200);
    expect((await browserCommand('execution-proof','POST')).status).toBe(201);
    expect((await browserCommand('participants/' + id, 'DELETE')).status).toBe(200);
  });
  it('issues a 4-hour presenter demo session strictly for demo schools and blocks real schools with 403', async () => {
    const demoRes = await call('presenter/demo/demo-session', 'POST');
    expect(demoRes.status).toBe(200);
    const demoData = (await demoRes.json()) as { ok: boolean; sessionToken: string; school: Record<string, unknown> };
    expect(demoData.ok).toBe(true);
    expect(typeof demoData.sessionToken).toBe('string');
    expect(demoData.sessionToken.split('.')).toHaveLength(3);
    expect(demoData.school).not.toHaveProperty('presenter_pin');

    // Valid demo session token accesses /presenter/demo/overview cleanly
    const overviewRes = await call('presenter/demo/overview', 'GET', undefined, demoData.sessionToken);
    expect(overviewRes.status).toBe(200);

    // Demo session token CANNOT access a real school's overview
    const crossSchoolRes = await call('presenter/taif-21/overview', 'GET', undefined, demoData.sessionToken);
    expect(crossSchoolRes.status).toBe(401);

    // Real schools like taif-21 are strictly rejected with 403 on demo-session
    const realRes = await call('presenter/taif-21/demo-session', 'POST');
    expect(realRes.status).toBe(403);
  });
});
