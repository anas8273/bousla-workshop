import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import app from '../worker';
import { sign } from 'hono/jwt';
import type { Env } from '../worker/env';
import { hasPreviousFiles, firstIncomplete, getCompletedStages, resumeStage } from '../shared/workshopProgress';
import { WARMUP_CHALLENGES, DEFAULT_TIME_SEGMENTS, PRIORITY_TASKS, PRE_ASSESSMENT_QUESTIONS, POST_ASSESSMENT_QUESTIONS } from '../shared/workshopContent';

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
const activities = {
  goal: { goalStatement: 'تصنّف الطالبة أربع جمل', evidenceTask: 'بطاقة خروج فردية' },
  priority: {
    buckets: Object.fromEntries(PRIORITY_TASKS.map(t => [t.id, t.idealBucket])),
    justification: 'أخصص وقت التدريب للمهارة الأساسية',
  },
  time: {
    totalDuration: 45, initialSegments: DEFAULT_TIME_SEGMENTS, emergencyTriggered: true,
    adjustedSegments: DEFAULT_TIME_SEGMENTS.map(s => ({
      ...s, minutes: s.minutes + (s.id === 'transitions' ? 2 : s.id === 'buffer' ? -2 : 0),
    })),
    adjustmentReason: 'استخدمت دقيقتين من الهامش المرن',
  },
  classroom: {
    selectedOptionId: 'clear-routine', spokenSentence: 'لنبدأ بتوزيع الأدوار',
    routineStep1: 'تحديد الدور', routineStep2: 'قراءة المهمة', routineStep3: 'تقديم الإجابة',
  },
  week_plan: { practice: 'بطاقة خروج', scheduleAndCount: 'حصتان يوم الأحد', indicator: 'إجابة صحيحة' },
};

async function saveActivity(path: string, key: keyof typeof activities, status = 'saved') {
  const response = await call(path + '/station/' + key, 'PUT', {
    status, data: activities[key], selfCheck: { observable: true, individual: true },
  });
  expect(response.status, key).toBe(200);
}

async function complete(path: string) {
  expect((await call(path + '/profile', 'PATCH', { warmupChallenge: WARMUP_CHALLENGES[0].id })).status).toBe(200);
  for (const type of ['pre', 'post'] as const) {
    expect((await call(path + '/assessment', 'POST', { attemptType: type, answers: answers(type) })).status).toBe(201);
  }
  for (const key of Object.keys(activities) as (keyof typeof activities)[]) await saveActivity(path, key);
}

const presenter = 'presenter/taif-21/';
const pin = 'test-session-pin';

describe('Workshop API on a fresh migrated database', () => {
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
  it('gives no demo certificate for two stations, the post test alone, or a draft plan', async () => {
    const { path } = await join('demo');
    await saveActivity(path, 'goal');
    await saveActivity(path, 'priority');
    const issue = () => call(path + '/certificate','POST');
    expect((await issue()).status).toBe(409);
    await call(path + '/assessment', 'POST', { attemptType: 'post', answers: answers('post') });
    expect((await issue()).status).toBe(409);
    const start = await (await call(path)).json() as any;
    expect(start.participant.attendance_status).toBe('pending');
    expect(start.certificate).toBeNull();
    await call(path + '/profile', 'PATCH', { warmupChallenge: WARMUP_CHALLENGES[0].id });
    await call(path + '/assessment', 'POST', { attemptType: 'practice', answers: answers('pre') });
    await saveActivity(path,'time');
    await saveActivity(path,'classroom');
    await saveActivity(path,'week_plan','draft');
    expect((await (await issue()).json() as any).nextStage).toBe('pre');
    await call(path + '/assessment', 'POST', { attemptType: 'pre', answers: answers('pre') });
    expect((await (await issue()).json() as any).nextStage).toBe('week_plan');
    await saveActivity(path,'week_plan');
    const issued = await issue();
    expect(issued.status).toBe(201);
    const { certificate, bundle } = await issued.json() as any;
    expect(getCompletedStages(bundle)).toHaveLength(8);
    expect(resumeStage(bundle)).toBe('certificate');
    expect((await (await issue()).json() as any).certificate.verify_code).toBe(certificate.verify_code);
  });
  it('uses all eight saved activities, redirects incomplete resumes even in a live closing, and ignores practice', async () => {
    const { path } = await join('demo');
    await complete(path);
    const full = await (await call(path)).json() as any;
    expect(firstIncomplete(full)).toBeUndefined();
    expect(getCompletedStages(full)).toHaveLength(8);
    for (const stage of getCompletedStages(full)) {
      const partial = structuredClone(full);
      if (stage === 'warmup') partial.participant.warmup_challenge = '';
      else if (stage === 'pre' || stage === 'post') partial.assessments.find((a: any) => a.attempt_type === stage).attempt_type = 'practice';
      else partial.products[stage].status = 'draft';
      partial.certificate = { status: 'active' };
      expect(resumeStage(partial)).toBe(stage);
      partial.school.mode = 'live';
      partial.school.active_stage = 'certificate';
      expect(resumeStage(partial)).toBe(stage);
    }
  });
  it('requires completion on single and bulk presenter issuance without approving a failed request', async () => {
    const { id, path } = await join();
    const single = () => call(presenter + 'participants/' + id, 'PATCH', { attendanceStatus: 'confirmed', issueCertificate: true }, pin);
    expect((await single()).status).toBe(409);
    expect((await (await call(path)).json() as any).participant.attendance_status).toBe('pending');
    await call(presenter + 'participants/' + id,'PATCH',{ attendanceStatus: 'confirmed' },pin);
    expect((await call(path + '/certificate','POST')).status).toBe(409);
    expect((await (await call(presenter + 'bulk-certificates','POST',undefined,pin)).json() as any).issuedCount).toBe(0);
    await complete(path);
    const roster = (await (await call(presenter + 'overview','GET',undefined,pin)).json() as any).roster;
    expect(roster[0].workshop_complete).toBe(1);
    expect((await single()).status).toBe(200);
    expect((await (await call(path)).json() as any).certificate.status).toBe('active');
  });
  it('locks new live issuance but can still retrieve an existing number after the session resets', async () => {
    const { id, path } = await join();
    await complete(path);
    await call(presenter + 'participants/' + id,'PATCH',{ attendanceStatus: 'confirmed' },pin);
    sqlite.exec("UPDATE schools SET mode='live', active_stage='week_plan' WHERE slug='taif-21'");
    expect((await call(path + '/certificate','POST')).status).toBe(409);
    expect((await call(presenter + 'bulk-certificates','POST',undefined,pin)).status).toBe(409);
    expect((await call(presenter + 'participants/' + id,'PATCH',{ issueCertificate:true },pin)).status).toBe(409);
    sqlite.exec("UPDATE schools SET active_stage='certificate' WHERE slug='taif-21'");
    const { certificate } = await (await call(path + '/certificate','POST')).json() as any;
    sqlite.exec("UPDATE schools SET active_stage='warmup', session_date='2999-01-01' WHERE slug='taif-21'");
    const again = await call(path + '/certificate','POST');
    expect(again.status).toBe(200);
    const returned = await again.json() as any;
    expect(returned.certificate.verify_code).toBe(certificate.verify_code);
    expect(returned.certificate.session_snapshot.session_date).toBe('2026-12-01');
    expect(resumeStage(returned.bundle)).toBe('certificate');
  });
  it('keeps a legacy school certificate downloadable without opening the closing or backdating the workshop', async () => {
    const { path, id } = await join();
    await call(presenter + 'participants/' + id, 'PATCH', { attendanceStatus: 'confirmed' }, pin);
    sqlite.exec("UPDATE schools SET session_date='', duration_minutes=45 WHERE slug='taif-21'");
    sqlite.prepare(`INSERT INTO certificates(id, participant_id, school_id, verify_code, recipient_name)
      VALUES('past', ?, 'school-taif-21', 'BSL-ARCHIVE', 'اسم قديم')`).run(id);
    sqlite.exec("UPDATE schools SET mode='live', active_stage='certificate', duration_minutes=2, session_date='2999-12-13' WHERE slug='taif-21'");
    const resumed = await (await call(path)).json() as any;
    expect(resumeStage(resumed)).toBe('warmup');
    expect(hasPreviousFiles(resumed)).toBe(true);
    expect(hasPreviousFiles({ ...resumed, school: { ...resumed.school, is_demo: 1 } })).toBe(false);
    expect(hasPreviousFiles({ ...resumed, participant: { ...resumed.participant, id: 'another' } })).toBe(false);
    expect(hasPreviousFiles({ ...resumed, school: { ...resumed.school, id: 'another' } })).toBe(false);
    const result = await call(path + '/certificate', 'POST');
    expect(result.status).toBe(200);
    expect((await result.json() as any).certificate).toMatchObject({
      verify_code: 'BSL-ARCHIVE', session_snapshot: { session_date: '', duration_minutes: 45 },
    });
    const report = await (await call(presenter + 'overview', 'GET', undefined, pin)).json() as any;
    expect(report.roster[0].certificate.session_snapshot).toMatchObject({ session_date: '', duration_minutes: 45 });
    expect(report.completedAllCount).toBe(0);
    expect(sqlite.prepare('SELECT count(*) AS n FROM certificates').get()?.n).toBe(1);
  });

  it('does not change the historic session on deliberate replacement, or silently recreate a withdrawn certificate', async () => {
    const { path, id } = await join();
    await complete(path);
    await call(presenter + 'participants/' + id, 'PATCH', { attendanceStatus: 'confirmed' }, pin);
    const original = (await (await call(path + '/certificate','POST')).json() as any).certificate;
    sqlite.exec("UPDATE schools SET duration_minutes=2, session_date='2026-12-09' WHERE slug='taif-21'");
    const reissue = await call(presenter + 'certificates/' + original.id + '/revoke', 'POST', { reissue: true }, pin);
    expect(reissue.status).toBe(200);
    const latest = (await (await call(path)).json() as any).certificate;
    expect(latest.verify_code).toBe((await reissue.json() as any).reissuedCode);
    expect(latest.verify_code).not.toEqual(original.verify_code);
    expect(latest.session_snapshot).toEqual(original.session_snapshot);
    expect((await call(presenter + 'certificates/' + original.id + '/revoke','POST',{ reissue: true },pin)).status).toBe(409);
    await call(presenter + 'certificates/' + latest.id + '/revoke','POST',{ reason:'مراجعة' },pin);
    const after = await (await call(path)).json() as any;
    expect(after.certificateWithdrawn).toBe(true);
    expect(after.certificate).toBeNull();
    expect((await call(path + '/certificate','POST')).status).toBe(409);
    expect((await (await call(presenter + 'bulk-certificates','POST',undefined,pin)).json() as any).issuedCount).toBe(0);
  });

  it('keeps pending, absent and future-dated records ineligible even after all activities', async () => {
    const { path, id } = await join();
    await complete(path);
    expect((await call(path + '/certificate', 'POST')).status).toBe(403);
    await call(presenter + 'participants/' + id, 'PATCH', { attendanceStatus: 'absent' }, pin);
    expect((await call(path + '/certificate', 'POST')).status).toBe(403);
    await call(presenter + 'participants/' + id, 'PATCH', { attendanceStatus: 'confirmed' }, pin);
    sqlite.exec("UPDATE schools SET mode='live', active_stage='certificate', session_date='2999-12-13',duration_minutes=2 WHERE slug='taif-21'");
    expect((await call(path + '/certificate', 'POST')).status).toBe(409);
    expect((await call(presenter + 'bulk-certificates','POST',undefined,pin)).status).toBe(409);
    expect((await call(presenter + 'participants/' + id, 'PATCH', {issueCertificate: true},pin)).status).toBe(409);
    expect((await (await call(path)).json() as any).certificate).toBeNull();
  });

  it('makes concurrent self-requests converge on one number and bulk skips it', async () => {
    const { path, id } = await join();
    await complete(path);
    await call(presenter + 'participants/' + id, 'PATCH', { attendanceStatus: 'confirmed' }, pin);
    const replies = await Promise.all([0,1,2].map(async () => {
      const res = await call(path + '/certificate','POST');
      expect([200,201]).toContain(res.status);
      return (await res.json() as any).certificate.verify_code;
    }));
    expect(new Set(replies).size).toBe(1);
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM certificates WHERE status='active'").get()?.n).toBe(1);
    expect((await (await call(presenter + 'bulk-certificates','POST',undefined,pin)).json() as any).issuedCount).toBe(0);
  });

  it('bulk issues only completed confirmed records in this school, skipping a saved draft and another school', async () => {
    const first = await join(), second = await join(), other = await join('demo');
    for (const row of [first, second, other]) {
      await complete(row.path);
      sqlite.prepare("UPDATE participants SET attendance_status='confirmed' WHERE id = ?").run(row.id);
    }
    await saveActivity(second.path,'time','draft');
    const issued = await call(presenter + 'bulk-certificates','POST',undefined,pin);
    expect((await issued.json() as any).issuedCount).toBe(1);
    expect((await (await call(first.path)).json() as any).certificate.status).toBe('active');
    expect((await (await call(second.path)).json() as any).certificate).toBeNull();
    expect((await (await call(other.path)).json() as any).certificate).toBeNull();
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
    await complete(path);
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
    await complete(path);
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
  it('exports current active numbers only, rechecks the presenter, and never substitutes a private report', async () => {
    const a = await join();
    const b = await join('demo');
    for (const row of [a,b]) await complete(row.path);
    await call(presenter + 'participants/' + a.id, 'PATCH', { attendanceStatus: 'confirmed' }, pin);
    const list = presenter + 'export.csv?scope=certificates&delimiter=semicolon';
    const download = () => call(list, 'GET', undefined, pin);
    expect((await call(list)).status).toBe(401);
    expect((await download()).status).toBe(404);
    const first = (await (await call(a.path + '/certificate', 'POST')).json() as any).certificate;
    const external = (await (await call(b.path + '/certificate', 'POST')).json() as any).certificate;
    const response = await download();
    expect(response.headers.get('X-Bousla-Export')).toBe('certificates');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const file = await response.text();
    expect(file).toContain('"اسم المشاركة";"رقم الشهادة";"تاريخ الورشة"');
    expect(file).toContain('/verify/' + first.verify_code);
    expect(file).not.toContain(external.verify_code);
    expect(file).not.toContain(a.path.split('/')[1]);
    expect(file).not.toMatch(/درجة|القبلي|البعدي|resume|تقييم/);
    await call(a.path + '/profile', 'PATCH', {displayName:'اسم مصحح'});
    const updated = await (await download()).text();
    expect(updated).not.toContain(first.verify_code);
    expect(updated).toContain('اسم مصحح');
    await call(presenter + 'participants/' + a.id, 'PATCH', { attendanceStatus: 'pending' }, pin);
    expect((await download()).status).toBe(404);
  });
  it('never loses an existing number when replacement cannot proceed on a historical pending record', async () => {
    const row = await join();
    sqlite.prepare(`INSERT INTO certificates (id, participant_id, school_id, verify_code, recipient_name)
      VALUES ('past-pending', ?, 'school-taif-21', 'BSL-OLD', 'اسم سابق')`).run(row.id);
    const result = await call(presenter + 'certificates/past-pending/revoke','POST',{reissue:true},pin);
    expect(result.status).toBe(409);
    const existing = (await (await call(row.path)).json() as any).certificate;
    expect(existing).toMatchObject({verify_code:'BSL-OLD',status:'active',revoke_reason:''});
    expect(sqlite.prepare('SELECT count(*) AS n FROM certificates').get()?.n).toBe(1);
  });
  it('honours attendance confirmed after completion, without duplicate issue or a page-specific clock', async () => {
    const {id,path} = await join();
    await complete(path);
    const active = async () => (await (await call(path)).json() as any);
    const waiting = await active();
    expect(waiting.serverTimeMs).toBeGreaterThan(0);
    expect(resumeStage(waiting)).toBe('certificate');
    expect(waiting.certificate).toBeNull();
    expect((await call(path + '/certificate','POST')).status).toBe(403);
    await call(presenter + 'participants/' + id,'PATCH',{ attendanceStatus:'confirmed' },pin);
    expect((await active()).participant.attendance_status).toBe('confirmed');
    const issue = await call(path + '/certificate','POST');
    const {certificate} = await issue.json() as any;
    expect(certificate.session_snapshot.duration_minutes).toBe(45);
    expect((await active()).certificate.verify_code).toBe(certificate.verify_code);
    expect((await call(path + '/certificate','POST')).status).toBe(200);
    expect(sqlite.prepare('SELECT count(*) AS n FROM certificates').get()?.n).toBe(1);
  });
  it('saves Arabic durations strictly, rejects empty or impossible replacements, and preserves prior session details', async () => {
    const settings = (data: unknown) => call(presenter + 'settings','PATCH',data,pin);
    expect((await settings({duration_minutes:'٤٠'})).status).toBe(200);
    for (const raw of ['', '٠', '٢٤١', '30.5']) expect((await settings({duration_minutes:raw})).status).toBe(400);
    expect((await settings({session_date:'2026-02-30'})).status).toBe(400);
    const school = (await (await call('schools/taif-21')).json() as any).school;
    expect(school).toMatchObject({duration_minutes:40,session_date:'2026-12-01'});
  });
  it('ignores unrelated saved activity from another school in both UI progress and issuance',async () => {
    const {path,id} = await join();
    await complete(path);
    await call(presenter + 'participants/' + id,'PATCH',{attendanceStatus:'confirmed'},pin);
    sqlite.prepare(`UPDATE station_products SET school_id=(SELECT id FROM schools WHERE slug='demo')
      WHERE participant_id=? AND station_key='time'`).run(id);
    sqlite.prepare(`UPDATE assessments SET school_id=(SELECT id FROM schools WHERE slug='demo')
      WHERE participant_id=? AND attempt_type='post'`).run(id);
    const progress = getCompletedStages(await (await call(path)).json() as any);
    expect(progress).toHaveLength(6);
    expect(progress).not.toContain('time');
    expect(progress).not.toContain('post');
    expect((await call(path+'/certificate','POST')).status).toBe(409);
  });

});
