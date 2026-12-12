import { firstIncomplete } from '../shared/workshopProgress';
import { durationLabel } from '../shared/durationLabel';
import { validDate, certificateDateError, certificateList } from '../shared/certificates';
import { Hono } from 'hono';
import { sign, verify, verifyWithJwks } from 'hono/jwt';
import { bodyLimit } from 'hono/body-limit';
import { reserveBudget, budgetKey } from './budget';
import { stationError } from './stations';
import type { Env } from './env';
import { aiRoutes } from './routes/ai';
import {
  PRE_ASSESSMENT_QUESTIONS,
  POST_ASSESSMENT_QUESTIONS,
  STAGE_ORDER,
  WARMUP_CHALLENGES,
} from '../shared/workshopContent';
import { computePairedImpact, parsePositiveMinutes, sanitizeCsvCell } from '../shared/analytics';
import type {
  AssessmentRecord,
  CertificateRecord,
  ParticipantRecord,
  SatisfactionRecord,
  SchoolConfig,
  StationKey,
  StationProductRecord,
  WeeklyFollowupRecord,
  WorkshopStage,
} from '../shared/types';

const app = new Hono<{ Bindings: Env }>();

// Baseline security headers for all routes
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
});

app.use('/api/*', bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: 'حجم الطلب يتجاوز الحد المسموح.' }, 413) }));
app.use('/api/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('Referrer-Policy', 'no-referrer');
});

const TEXT_FIELDS = new Set([
  'displayName','warmupChallenge','lessonTopic','gradeLevel','credential','note','observation','barrier','nextAdjustment',
  'aiFeedback','reason','slug','join_code','school_name','presenter_name','presenter_role','presenter_email','principal_name',
  'workshop_title','session_date','presenter_pin','logo_url','question','stage','text','context','teacherName','goal',
  'priority','timeReason','routine','weekPractice','schoolName','presenterName','principalName'
]);
app.use('/api/*', async (c, next) => {
  if (c.req.raw.body && /application\/json/i.test(c.req.header('content-type') || '') && (await c.req.text()).length > 0) {
    const data = await readJsonBody<Record<string, unknown>>(c);
    if (!data || Object.entries(data).some(([key, value]) =>
      (TEXT_FIELDS.has(key) && (typeof value !== 'string' || value.length > (key === 'credential' ? 16000 : 5000))) ||
      (['duration_minutes', 'applicationsCount', 'rating'].includes(key) && typeof value !== 'string' && typeof value !== 'number') ||
      (['reissue', 'issueCertificate'].includes(key) && typeof value !== 'boolean')
    )) return c.json({ error: 'بيانات الطلب غير صالحة. راجعي الحقول ثم أعيدي المحاولة.' }, 400);
  }
  await next();
});

function randomToken(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomVerifyCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(10);
  crypto.getRandomValues(arr);
  const raw = Array.from(arr, (b) => chars[b % chars.length]).join('');
  return `BSL-${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
}

function randomExecutionCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(10);
  crypto.getRandomValues(arr);
  const raw = Array.from(arr, (b) => chars[b % chars.length]).join('');
  return `EXEC-${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
}

function sanitizePublicSchool(
  school: SchoolConfig & { presenter_pin?: string; presenter_email?: string }
): SchoolConfig {
  return {
    id: school.id, slug: school.slug, join_code: school.join_code, workshop_title: school.workshop_title,
    school_name: school.school_name, presenter_name: school.presenter_name, presenter_role: school.presenter_role,
    principal_name: school.principal_name, session_date: school.session_date, duration_minutes: school.duration_minutes,
    logo_url: school.logo_url, mode: school.mode, active_stage: school.active_stage, cert_policy: school.cert_policy,
    is_demo: school.is_demo, is_active: school.is_active,
  };
}

function safeParseAnswersJson(raw: string | null | undefined): Record<string, string> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
    return {};
  } catch {
    return {};
  }
}

async function readJsonBody<T extends Record<string, unknown>>(c: {
  req: { json: <U>() => Promise<U> };
}): Promise<T | null> {
  try {
    const parsed = await c.req.json<unknown>();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

const OWNER_SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

interface OwnerTokenPayload {
  email: string;
  role: 'owner';
  iat: number;
  exp: number;
}

function getOwnerEmail(env: Env): string {
  return (env.OWNER_EMAIL || 'upgrade.sa.academic@gmail.com').trim().toLowerCase();
}

function getOwnerSessionSecret(env: Env): string {
  const secret = (env.OWNER_SESSION_SECRET || '').trim();
  return secret.length >= 32 ? secret : '';
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlEncodeString(str: string): string {
  return base64UrlEncodeBytes(new TextEncoder().encode(str));
}

function base64UrlDecodeToBytes(input: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
    const binary = atob(padded);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importOwnerHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signOwnerToken(env: Env, email: string): Promise<string> {
  const secret = getOwnerSessionSecret(env);
  if (!secret) {
    throw new Error('OWNER_SESSION_SECRET_MISSING');
  }
  const now = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncodeString(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: OwnerTokenPayload = {
    email: email.trim().toLowerCase(),
    role: 'owner',
    iat: now,
    exp: now + OWNER_SESSION_TTL_SECONDS,
  };
  const payloadB64 = base64UrlEncodeString(JSON.stringify(payload));
  const signingInput = `${headerB64}.${payloadB64}`;
  const key = await importOwnerHmacKey(secret);
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
  const sigB64 = base64UrlEncodeBytes(new Uint8Array(sigBuf));
  return `${signingInput}.${sigB64}`;
}

async function verifyOwnerToken(env: Env, token: string): Promise<OwnerTokenPayload | null> {
  const secret = getOwnerSessionSecret(env);
  if (!secret || !token) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  const sigBytes = base64UrlDecodeToBytes(sigB64);
  const payloadBytes = base64UrlDecodeToBytes(payloadB64);
  if (!sigBytes || !payloadBytes) return null;

  try {
    const key = await importOwnerHmacKey(secret);
    const signingInput = `${headerB64}.${payloadB64}`;
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(signingInput)
    );
    if (!valid) return null;

    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as Partial<OwnerTokenPayload>;
    if (
      payload.role !== 'owner' ||
      typeof payload.email !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }

    const now = Math.floor(Date.now() / 1000);
    if (payload.exp <= now) return null;

    const normalizedEmail = payload.email.trim().toLowerCase();
    if (normalizedEmail !== getOwnerEmail(env)) return null;

    return {
      email: normalizedEmail,
      role: 'owner',
      iat: typeof payload.iat === 'number' ? payload.iat : 0,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

async function requireOwnerSession(c: {
  env: Env;
  req: { header: (name: string) => string | undefined };
}): Promise<OwnerTokenPayload | null> {
  const authHeader = c.req.header('Authorization') || c.req.header('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  return verifyOwnerToken(c.env, token);
}

function randomJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(4);
  crypto.getRandomValues(arr);
  return 'BSL' + Array.from(arr, (b) => chars[b % chars.length]).join('');
}

function sanitizeSlug(raw?: string): string {
  const cleaned = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `school-${randomToken(3)}`;
}

async function fetchOwnerSchoolById(db: D1Database, id: string) {
  return db
    .prepare(
      `SELECT s.*,
        (SELECT COUNT(*) FROM participants p WHERE p.school_id = s.id) as participants_count,
        (SELECT COUNT(*) FROM certificates ct WHERE ct.school_id = s.id AND ct.status = 'active') as certificates_count
       FROM schools s
       WHERE s.id = ?
       LIMIT 1`
    )
    .bind(id)
    .first();
}

interface VerifiedGoogleUser {
  sub: string;
  email: string;
  authoritativeEmail: boolean;
  name: string;
  picture: string;
}

async function verifyGoogleIdToken(credential: string, clientId?: string): Promise<VerifiedGoogleUser | null> {
  if (!credential || !clientId?.trim()) return null;
  try {
    const data = await verifyWithJwks(credential, {
      jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
      allowedAlgorithms: ['RS256'],
      verification: { aud: clientId.trim(), iss: /^(?:https:\/\/)?accounts\.google\.com$/ },
    }, { cf: { cacheEverything: true }, signal: AbortSignal.timeout(5000) });
    if (typeof data.sub !== 'string' || !data.sub.trim() || typeof data.email !== 'string' ||
        !data.email.trim() || data.email_verified !== true || typeof data.exp !== 'number' ||
        data.aud !== clientId.trim()) return null;
    const email = data.email.trim().toLowerCase();
    return {
      sub: data.sub, email,
      authoritativeEmail: email.endsWith('@gmail.com') || (typeof data.hd === 'string' && Boolean(data.hd.trim())),
      name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : email.split('@')[0],
      picture: typeof data.picture === 'string' ? data.picture : '',
    };
  } catch {
    return null;
  }
}

async function resolveSchoolAnyStatus(db: D1Database, slugOrCode: string) {
  const cleaned = slugOrCode.trim();
  const bySlug = await db
    .prepare('SELECT * FROM schools WHERE LOWER(slug) = LOWER(?) LIMIT 1')
    .bind(cleaned)
    .first<SchoolConfig & { presenter_pin: string }>();
  if (bySlug) return bySlug;

  const byCode = await db
    .prepare('SELECT * FROM schools WHERE LOWER(join_code) = LOWER(?) LIMIT 1')
    .bind(cleaned)
    .first<SchoolConfig & { presenter_pin: string }>();
  return byCode || null;
}

async function resolveSchool(db: D1Database, slugOrCode: string) {
  const found = await resolveSchoolAnyStatus(db, slugOrCode);
  if (!found || Number(found.is_active) !== 1) return null;
  return found;
}

function withSnapshot(cert: CertificateRecord & { snapshot_json?: string | null }) {
  const { snapshot_json, ...record } = cert;
  return { ...record, session_snapshot: snapshot_json ? JSON.parse(snapshot_json) : undefined };
}

async function buildParticipantBundle(db: D1Database, token: string) {
  const participant = await db
    .prepare('SELECT * FROM participants WHERE recovery_token = ? LIMIT 1')
    .bind(token)
    .first<ParticipantRecord>();
  if (!participant) return null;

  const school = await db
    .prepare('SELECT * FROM schools WHERE id = ? LIMIT 1')
    .bind(participant.school_id)
    .first<SchoolConfig & { presenter_pin: string }>();
  if (!school || !school.is_active) return null;

  const [assessmentsRes, productsRes, cert, satisfaction, followup, window] = await Promise.all([
    db
      .prepare('SELECT * FROM assessments WHERE participant_id = ? AND school_id = ? ORDER BY submitted_at ASC')
      .bind(participant.id, school.id)
      .all<AssessmentRecord>(),
    db
      .prepare('SELECT * FROM station_products WHERE participant_id = ? AND school_id = ?')
      .bind(participant.id, school.id)
      .all<StationProductRecord>(),
    db
      .prepare("SELECT * FROM certificates WHERE participant_id = ? AND school_id = ? ORDER BY (status = 'active') DESC, version DESC LIMIT 1")
      .bind(participant.id, school.id)
      .first<CertificateRecord>(),
    db
      .prepare('SELECT * FROM satisfaction_responses WHERE participant_id = ? LIMIT 1')
      .bind(participant.id)
      .first<SatisfactionRecord>(),
    db
      .prepare('SELECT * FROM weekly_followups WHERE participant_id = ? LIMIT 1')
      .bind(participant.id)
      .first<WeeklyFollowupRecord>(),
    db.prepare('SELECT available_on FROM weekly_followup_windows WHERE participant_id = ?')
      .bind(participant.id).first<{ available_on: string }>(),
  ]);

  const productsMap: Partial<Record<StationKey, StationProductRecord>> = {};
  for (const row of productsRes.results || []) {
    productsMap[row.station_key] = row;
  }

  const submittedOn = followup ? new Date(Date.parse(followup.submitted_at.replace(' ', 'T') + 'Z') + 3 * 3600000).toISOString().slice(0, 10) : '';
  const acceptedFollowup = window && submittedOn >= window.available_on ? followup : null;
  return {
    school: sanitizePublicSchool(school),
    serverTimeMs: Date.now(),
    participant,
    assessments: assessmentsRes.results || [],
    products: productsMap,
    certificate: cert?.status === 'active' ? withSnapshot(cert) : null,
    certificateWithdrawn: cert?.status === 'revoked',
    satisfaction: satisfaction || null,
    followup: acceptedFollowup,
    followupDraft: acceptedFollowup ? null : followup,
    followupAvailableOn: window?.available_on ?? null,
  };
}

// Health check
app.get('/api/health', (c) => c.json({ ok: true, service: 'al-bousla-workshop' }));

// Public Google OAuth config (safe public client ID only)
app.get('/api/auth/config', (c) => {
  const clientId = (c.env.GOOGLE_CLIENT_ID || '').trim();
  return c.json({ googleEnabled: Boolean(clientId), googleClientId: clientId });
});

// Teacher: 1-tap Google Sign-In / Resume across devices
app.post('/api/schools/:slugOrCode/join-google', async (c) => {
  const school = await resolveSchool(c.env.DB, c.req.param('slugOrCode'));
  if (!school) return c.json({ error: 'رمز المدرسة غير صحيح أو الورشة غير مفعلة.' }, 404);

  const body = await readJsonBody<{ credential?: string }>(c);
  if (!body) return c.json({ error: 'بيانات الطلب غير صالحة.' }, 400);
  const gUser = await verifyGoogleIdToken(body.credential || '', c.env.GOOGLE_CLIENT_ID);
  if (!gUser) return c.json({ error: 'تعذر التحقق من حساب Google، يرجى المحاولة مجددًا.' }, 401);

  // Resume existing record if this Google account already joined this school!
  const existing = await c.env.DB.prepare(
    'SELECT * FROM participants WHERE school_id = ? AND google_sub = ? LIMIT 1'
  )
    .bind(school.id, gUser.sub)
    .first<ParticipantRecord>();

  if (existing) {
    await c.env.DB.prepare("UPDATE participants SET last_seen_at = datetime('now'), avatar_url = ? WHERE id = ?")
      .bind(gUser.picture, existing.id)
      .run();
    const bundle = await buildParticipantBundle(c.env.DB, existing.recovery_token);
    return c.json(bundle);
  }

  const id = crypto.randomUUID();
  const recoveryToken = randomToken(18);
  const result = await c.env.DB.prepare(
    `INSERT INTO participants (id, school_id, display_name, recovery_token, attendance_status, google_sub, email, avatar_url)
     SELECT ?1, ?2, ?3, ?4, 'pending', ?5, ?6, ?7
     WHERE NOT EXISTS (SELECT 1 FROM participants WHERE school_id = ?2 AND google_sub = ?5)`
  )
    .bind(id, school.id, gUser.name, recoveryToken, gUser.sub, gUser.email, gUser.picture)
    .run();

  const joined = await c.env.DB.prepare('SELECT recovery_token FROM participants WHERE school_id = ? AND google_sub = ? ORDER BY created_at, rowid LIMIT 1')
    .bind(school.id, gUser.sub).first<{ recovery_token: string }>();
  const bundle = joined ? await buildParticipantBundle(c.env.DB, joined.recovery_token) : null;
  return c.json(bundle, result.meta.changes ? 201 : 200);
});

// Presenter: 1-tap Google Sign-In (allowed if email matches school.presenter_email OR OWNER_EMAIL)
app.post('/api/auth/google-presenter/:slug', async (c) => {
  const school = await resolveSchool(c.env.DB, c.req.param('slug'));
  if (!school) return c.json({ error: 'المدرسة غير موجودة.' }, 404);

  const body = await readJsonBody<{ credential?: string }>(c);
  if (!body) return c.json({ error: 'بيانات الطلب غير صالحة.' }, 400);
  const gUser = await verifyGoogleIdToken(body.credential || '', c.env.GOOGLE_CLIENT_ID);
  if (!gUser) return c.json({ error: 'تعذر التحقق من حساب Google.' }, 401);

  const allowedPresenterEmail = ((school as any).presenter_email || '').trim().toLowerCase();
  const ownerEmail = getOwnerEmail(c.env);

  if (!gUser.authoritativeEmail || (gUser.email !== ownerEmail && (!allowedPresenterEmail || gUser.email !== allowedPresenterEmail))) {
    return c.json(
      { error: `الحساب (${gUser.email}) غير مخوّل لإدارة هذه المدرسة؛ استخدمي رمز PIN أو اطلبي من المالك ربط بريدك.` },
      403
    );
  }

  const secret = getOwnerSessionSecret(c.env);
  if (!secret) return c.json({ error: 'يلزم إعداد مفتاح الجلسات على الخادم لإتمام تسجيل الدخول.' }, 503);
  // Existing clients send the returned credential in the presenter header.
  const session = await sign({ aud: 'bousla-presenter', sub: gUser.sub, email: gUser.email,
    school: school.id, exp: Math.floor(Date.now() / 1000) + OWNER_SESSION_TTL_SECONDS }, secret, 'HS256');
  return c.json({ ok: true, pin: session, email: gUser.email });
});

// Owner: 1-tap Google Sign-In (allowed strictly for OWNER_EMAIL; issues HMAC-SHA256 signed session token)
app.post('/api/auth/google-owner', async (c) => {
  const body = await c.req.json<{ credential?: string }>().catch(() => ({ credential: '' }));
  const gUser = await verifyGoogleIdToken(body.credential || '', c.env.GOOGLE_CLIENT_ID);
  if (!gUser) return c.json({ error: 'تعذر التحقق من حساب Google.' }, 401);

  if (!gUser.authoritativeEmail || gUser.email !== getOwnerEmail(c.env)) {
    return c.json({ error: `الحساب (${gUser.email}) غير مخوّل للدخول إلى لوحة المالك.` }, 403);
  }

  try {
    const token = await signOwnerToken(c.env, gUser.email);
    return c.json({
      ok: true,
      token,
      email: gUser.email,
      name: gUser.name,
      picture: gUser.picture,
    });
  } catch {
    return c.json({ error: 'تعذر إنشاء جلسة المالك؛ لم يتم إعداد مفتاح التوقيع على الخادم.' }, 500);
  }
});

// AI routes
app.route('/api/ai', aiRoutes);

// Public: resolve school by slug or join_code (distinguishes 410 disabled vs 404 unknown)
app.get('/api/schools/:slugOrCode', async (c) => {
  const school = await resolveSchoolAnyStatus(c.env.DB, c.req.param('slugOrCode'));
  if (!school) {
    return c.json({ error: 'تعذر العثور على رمز المدرسة أو رابط الورشة.' }, 404);
  }
  if (Number(school.is_active) !== 1) {
    return c.json({ error: 'تم إيقاف رابط هذه المدرسة مؤقتًا من قِبل الإدارة.', disabled: true }, 410);
  }
  return c.json({ school: sanitizePublicSchool(school) });
});

// Public: join a school workshop (allows duplicate display names cleanly via independent UUIDs)
app.post('/api/schools/:slugOrCode/join', async (c) => {
  const school = await resolveSchool(c.env.DB, c.req.param('slugOrCode'));
  if (!school) {
    return c.json({ error: 'رمز المدرسة غير صحيح أو الورشة غير مفعلة حاليًا.' }, 404);
  }

  const body = await readJsonBody<{ displayName?: string; lessonTopic?: string; gradeLevel?: string }>(c);
  if (!body) {
    return c.json({ error: 'بيانات الطلب غير صالحة.' }, 400);
  }
  const displayName = (body.displayName || '').trim();
  if (displayName.length < 2 || displayName.length > 100) {
    return c.json({ error: 'يرجى كتابة الاسم الكامل (حرفين على الأقل) للانضمام.' }, 400);
  }

  const id = crypto.randomUUID();
  const recoveryToken = randomToken(18);
  const initialAttendance = 'pending';

  await c.env.DB.prepare(
    `INSERT INTO participants (id, school_id, display_name, recovery_token, attendance_status, lesson_topic, grade_level)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      school.id,
      displayName,
      recoveryToken,
      initialAttendance,
      (body.lessonTopic || '').trim(),
      (body.gradeLevel || '').trim()
    )
    .run();

  const bundle = await buildParticipantBundle(c.env.DB, recoveryToken);
  return c.json(bundle, 201);
});

// Participant recovery links follow the school's availability, including after a previous login.
app.use('/api/participant/:token/*', async (c, next) => {
  const school = await c.env.DB.prepare(`SELECT s.is_active, s.mode, s.active_stage FROM schools s
    JOIN participants p ON p.school_id = s.id WHERE p.recovery_token = ?`).bind((c.req.header('x-participant-token') || c.req.param('token'))).first<SchoolConfig>();
  if (!school) return c.json({ error: 'تعذر العثور على سجل المشاركة.' }, 404);
  if (!school.is_active) return c.json({ error: 'أوقفت الإدارة رابط الورشة مؤقتًا.' }, 410);
  if (school.mode === 'live' && c.req.method !== 'GET') {
    const action = c.req.path.split('/').slice(4);
    let stage: WorkshopStage | undefined;
    if (action[0] === 'assessment') {
      const body = await readJsonBody<{ attemptType?: string }>(c);
      stage = body?.attemptType === 'pre' ? 'pre' : 'post';
    }
    if (action[0] === 'station') stage = action[1] as StationKey;
    if (action[0] === 'followup') stage = 'week_plan';
    // The certificate route checks the stage after looking up an already issued copy.
    if (action[0] === 'satisfaction') stage = 'certificate';
    if (stage && STAGE_ORDER.indexOf(stage) > STAGE_ORDER.indexOf(school.active_stage)) {
      return c.json({ error: 'لم تفتح مقدمة الورشة هذه المرحلة بعد.' }, 409);
    }
  }
  await next();
});

// Participant: fetch own bundle by recovery_token
app.get('/api/participant/:token', async (c) => {
  const token = (c.req.header('x-participant-token') || c.req.param('token'));
  const bundle = await buildParticipantBundle(c.env.DB, token);
  if (!bundle) {
    return c.json({ error: 'تعذر العثور على سجل المشاركة.' }, 404);
  }
  await c.env.DB.prepare("UPDATE participants SET last_seen_at = datetime('now') WHERE id = ?")
    .bind(bundle.participant.id)
    .run();
  return c.json(bundle);
});

// Participant: update warmup / lesson topic / display name (preserving ID & scores + cleanly reissuing cert if active)
app.patch('/api/participant/:token/profile', async (c) => {
  const token = (c.req.header('x-participant-token') || c.req.param('token'));
  const participant = await c.env.DB.prepare('SELECT * FROM participants WHERE recovery_token = ? LIMIT 1')
    .bind(token)
    .first<ParticipantRecord>();
  if (!participant) return c.json({ error: 'سجل غير موجود.' }, 404);

  const body = await readJsonBody<{
    displayName?: string;
    warmupChallenge?: string;
    lessonTopic?: string;
    gradeLevel?: string;
  }>(c);
  if (!body) return c.json({ error: 'بيانات التحديث غير صالحة.' }, 400);

  if (body.displayName !== undefined && body.displayName.trim().length < 2) {
    return c.json({ error: 'يرجى كتابة الاسم الكامل (حرفين على الأقل).' }, 400);
  }

  if (body.warmupChallenge && !WARMUP_CHALLENGES.some(ch => ch.id === body.warmupChallenge)) {
    return c.json({ error: 'اختاري أحد تحديات التهيئة المعروضة.' }, 400);
  }
  const newName = body.displayName !== undefined ? body.displayName.trim() : null;
  const newChallenge = body.warmupChallenge !== undefined ? body.warmupChallenge.trim() : null;
  const newTopic = body.lessonTopic !== undefined ? body.lessonTopic.trim() : null;
  const newGrade = body.gradeLevel !== undefined ? body.gradeLevel.trim() : null;

  await c.env.DB.prepare(
    `UPDATE participants
     SET display_name = COALESCE(?, display_name), warmup_challenge = COALESCE(?, warmup_challenge), lesson_topic = COALESCE(?, lesson_topic), grade_level = COALESCE(?, grade_level), last_seen_at = datetime('now')
     WHERE id = ?`
  )
    .bind(newName, newChallenge, newTopic, newGrade, participant.id)
    .run();

  const bundle = await buildParticipantBundle(c.env.DB, token);
  return c.json(bundle);
});

// Participant: submit assessment (pre / post / practice) — idempotent for primary attempts
app.post('/api/participant/:token/assessment', async (c) => {
  const token = (c.req.header('x-participant-token') || c.req.param('token'));
  const participant = await c.env.DB.prepare('SELECT * FROM participants WHERE recovery_token = ? LIMIT 1')
    .bind(token)
    .first<ParticipantRecord>();
  if (!participant) return c.json({ error: 'سجل غير موجود.' }, 404);

  const school = await c.env.DB.prepare('SELECT * FROM schools WHERE id = ? LIMIT 1')
    .bind(participant.school_id)
    .first<SchoolConfig>();
  if (!school) return c.json({ error: 'الورشة غير موجودة.' }, 404);

  const body = await readJsonBody<{
    attemptType?: 'pre' | 'post' | 'practice';
    answers?: Record<string, string>;
  }>(c);
  if (!body) return c.json({ error: 'بيانات القياس غير صالحة.' }, 400);

  const attemptType = body.attemptType;
  if (!attemptType || !['pre', 'post', 'practice'].includes(attemptType)) {
    return c.json({ error: 'نوع القياس غير صالح.' }, 400);
  }

  const questions = attemptType === 'post' ? POST_ASSESSMENT_QUESTIONS : PRE_ASSESSMENT_QUESTIONS;
  const answers =
    body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers) ? body.answers : {};

  // Require all 4 questions to be answered before marking complete
  const missing = questions.filter((q) => !answers[q.id]);
  if (missing.length > 0) {
    return c.json(
      { error: `يرجى الإجابة عن جميع الأسئلة الأربعة أولًا (متبقي ${missing.length}).`, missingIds: missing.map((m) => m.id) },
      400
    );
  }

  if (questions.some(q => !q.options.some(option => option.key === answers[q.id]))) {
    return c.json({ error: 'اختاري إجابة من البدائل المعروضة لكل سؤال.' }, 400);
  }

  // Idempotency: primary pre or post cannot be overwritten or duplicated
  if (attemptType === 'pre' || attemptType === 'post') {
    const existing = await c.env.DB.prepare(
      'SELECT * FROM assessments WHERE participant_id = ? AND attempt_type = ? LIMIT 1'
    )
      .bind(participant.id, attemptType)
      .first<AssessmentRecord>();

    if (existing) {
      const bundle = await buildParticipantBundle(c.env.DB, token);
      return c.json({ alreadySubmitted: true, assessment: existing, bundle });
    }
  }

  let score = 0;
  for (const q of questions) {
    if (answers[q.id] === q.correctKey) score += 1;
  }

  // Classify the first submission against the data visible at the instant the attempt is written.
  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO assessments (id, participant_id, school_id, attempt_type, question_set_version, answers_json, score, max_score, is_late)
     VALUES (?1, ?2, ?3, ?4, 'v1-4q', ?5, ?6, ?7, ?4 = 'pre' AND (
       EXISTS(SELECT 1 FROM station_products WHERE participant_id = ?2 AND status = 'saved') OR
       EXISTS(SELECT 1 FROM assessments WHERE participant_id = ?2 AND attempt_type IN ('post','practice')) OR
       EXISTS(SELECT 1 FROM schools WHERE id = ?3 AND mode = 'live' AND active_stage NOT IN ('warmup','pre'))
     )) ON CONFLICT DO NOTHING`
  )
    .bind(id, participant.id, participant.school_id, attemptType, JSON.stringify(answers), score, questions.length)
    .run();

  const bundle = await buildParticipantBundle(c.env.DB, token);
  const stored = bundle?.assessments.find(a => a.attempt_type === attemptType);
  if (attemptType !== 'practice' && stored && stored.id !== id) return c.json({ alreadySubmitted: true, assessment: stored, bundle });
  return c.json({ alreadySubmitted: false, score, maxScore: questions.length, isLate: Boolean(stored?.is_late), bundle }, 201);
});

// Participant: save station product (goal / priority / time / classroom / week_plan)
app.put('/api/participant/:token/station/:key', async (c) => {
  const token = (c.req.header('x-participant-token') || c.req.param('token'));
  const stationKey = c.req.param('key') as StationKey;
  if (!['goal', 'priority', 'time', 'classroom', 'week_plan'].includes(stationKey)) {
    return c.json({ error: 'محطة غير صالحة.' }, 400);
  }

  const participant = await c.env.DB.prepare('SELECT * FROM participants WHERE recovery_token = ? LIMIT 1')
    .bind(token)
    .first<ParticipantRecord>();
  if (!participant) return c.json({ error: 'سجل غير موجود.' }, 404);

  const body = await readJsonBody<{
    data?: unknown;
    selfCheck?: unknown;
    aiFeedback?: string;
    status?: 'draft' | 'saved';
    expectedRevision?: number;
  }>(c);
  if (!body) return c.json({ error: 'بيانات المحطة غير صالحة.' }, 400);

  const status = body.status ?? 'saved';
  if (!['draft', 'saved'].includes(status) || (body.expectedRevision !== undefined &&
      (!Number.isInteger(body.expectedRevision) || body.expectedRevision < 0))) {
    return c.json({ error: 'حالة الحفظ أو رقم المراجعة غير صالح.' }, 400);
  }
  const validationError = stationError(stationKey, body.data, status);
  if (validationError) return c.json({ error: validationError }, 400);
  if (status === 'saved' && stationKey === 'goal') {
    const checks = body.selfCheck as { observable?: boolean; individual?: boolean } | undefined;
    if (checks?.observable !== true || checks?.individual !== true) return c.json({ error: 'أكّدي محكّي الهدف ودليل التحقق قبل الحفظ.' }, 400);
  }
  const revision = body.expectedRevision ?? null;
  const write = await c.env.DB.prepare(`INSERT INTO station_products
    (id, participant_id, school_id, station_key, data_json, self_check_json, ai_feedback, status)
    SELECT ?, ?, ?, ?, ?, ?, COALESCE(?, ''), ?
    WHERE ?9 IS NULL OR ?9 = 0 OR EXISTS (
      SELECT 1 FROM station_products WHERE participant_id = ?2 AND station_key = ?4)
    ON CONFLICT(participant_id, station_key) DO UPDATE SET data_json = excluded.data_json,
    self_check_json = excluded.self_check_json, ai_feedback = COALESCE(?7, station_products.ai_feedback),
    status = excluded.status, updated_at = datetime('now'), revision = revision + 1
    WHERE ?9 IS NULL OR revision = ?9`)
    .bind(crypto.randomUUID(), participant.id, participant.school_id, stationKey, JSON.stringify(body.data),
      JSON.stringify(body.selfCheck || {}), body.aiFeedback ?? null, status, revision).run();
  if (!write.meta.changes) return c.json({ error: 'حُفظ تعديل أحدث. أعيدي فتح المحطة لمراجعة النسخة المحفوظة قبل التعديل.', code: 'revision_conflict' }, 409);

  const bundle = await buildParticipantBundle(c.env.DB, token);
  return c.json({ ok: true, bundle });
});

// Participant: submit satisfaction
app.post('/api/participant/:token/satisfaction', async (c) => {
  const token = (c.req.header('x-participant-token') || c.req.param('token'));
  const participant = await c.env.DB.prepare('SELECT * FROM participants WHERE recovery_token = ? LIMIT 1')
    .bind(token)
    .first<ParticipantRecord>();
  if (!participant) return c.json({ error: 'سجل غير موجود.' }, 404);

  const body = await readJsonBody<{ rating?: number | string; note?: string }>(c);
  if (!body) return c.json({ error: 'بيانات التقييم غير صالحة.' }, 400);
  const parsedRating = body.rating !== undefined ? parsePositiveMinutes(body.rating) : null;
  const rating = parsedRating ?? Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return c.json({ error: 'التقييم يجب أن يكون بين ١ و ٥.' }, 400);
  }

  await c.env.DB.prepare(
    `INSERT INTO satisfaction_responses (id, participant_id, school_id, rating, note)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(participant_id) DO UPDATE SET rating = excluded.rating, note = excluded.note`
  )
    .bind(crypto.randomUUID(), participant.id, participant.school_id, rating, (body.note || '').trim())
    .run();

  const bundle = await buildParticipantBundle(c.env.DB, token);
  return c.json({ ok: true, bundle });
});

// Participant: submit 1-week follow-up
app.post('/api/participant/:token/followup', async (c) => {
  const token = (c.req.header('x-participant-token') || c.req.param('token'));
  const participant = await c.env.DB.prepare('SELECT * FROM participants WHERE recovery_token = ? LIMIT 1')
    .bind(token)
    .first<ParticipantRecord>();
  if (!participant) return c.json({ error: 'سجل غير موجود.' }, 404);

  const body = await readJsonBody<{
    applicationsCount?: number | string;
    observation?: string;
    barrier?: string;
    nextAdjustment?: string;
  }>(c);
  if (!body) return c.json({ error: 'بيانات المتابعة غير صالحة.' }, 400);
  const window = await c.env.DB.prepare(`SELECT available_on, date('now', '+3 hours') AS today
    FROM weekly_followup_windows WHERE participant_id = ?`).bind(participant.id).first<{available_on: string; today: string}>();
  if (!window) return c.json({ error: 'احفظي خطة الأسبوع أولًا لتحديد موعد متابعة التطبيق.' }, 409);
  if (window.today < window.available_on) return c.json({ error: `تفتح متابعة التطبيق يوم ${window.available_on} بتوقيت الرياض.`, availableOn: window.available_on }, 409);

  const parsedApps =
    body.applicationsCount !== undefined ? parsePositiveMinutes(body.applicationsCount) : 0;
  if (parsedApps === null || parsedApps > 30 || body.applicationsCount === undefined) return c.json({ error: 'حددي عدد مرات التطبيق بين صفر و٣٠.' }, 400);
  if (!body.observation?.trim() && (parsedApps > 0 || !body.barrier?.trim())) {
    return c.json({ error: 'دوّني ملاحظة عن التطبيق، أو اذكري العائق إذا لم تطبقي بعد.' }, 400);
  }
  const applicationsCount = parsedApps;

  await c.env.DB.prepare(
    `INSERT INTO weekly_followups (id, participant_id, school_id, applications_count, observation, barrier, next_adjustment)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(participant_id) DO UPDATE SET
       applications_count = excluded.applications_count,
       observation = excluded.observation,
       barrier = excluded.barrier,
       next_adjustment = excluded.next_adjustment,
       submitted_at = datetime('now')`
  )
    .bind(
      crypto.randomUUID(),
      participant.id,
      participant.school_id,
      applicationsCount,
      (body.observation || '').trim(),
      (body.barrier || '').trim(),
      (body.nextAdjustment || '').trim()
    )
    .run();

  const bundle = await buildParticipantBundle(c.env.DB, token);
  return c.json({ ok: true, bundle });
});

// Same eight requirements as firstIncomplete(). Check inside INSERT as well as in the UI.
// A draft, a practice attempt or another school's record must never count.
const completedSql = `length(trim(p.warmup_challenge)) > 0
  AND (SELECT COUNT(DISTINCT a.attempt_type) FROM assessments a
       WHERE a.participant_id = p.id AND a.school_id = p.school_id AND a.attempt_type IN ('pre','post')) = 2
  AND (SELECT COUNT(DISTINCT sp.station_key) FROM station_products sp
       WHERE sp.participant_id = p.id AND sp.school_id = p.school_id AND sp.status = 'saved'
         AND sp.station_key IN ('goal','priority','time','classroom','week_plan')) = 5`;

function newIssueError(school: SchoolConfig) {
  return school.mode === 'live' && school.active_stage !== 'certificate'
    ? 'افتحي الختام في الجلسة المباشرة قبل إصدار الشهادات.'
    : certificateDateError(school);
}

function issueCertificate(db: D1Database, participantId: string, schoolId: string, onlyFirst: boolean, replacement?: { code: string; sourceId: string; nextId: string }) {
  return db.prepare(`INSERT INTO certificates (id, participant_id, school_id, verify_code, recipient_name, version, status, snapshot_json)
    SELECT ?1, p.id, p.school_id, ?2, p.display_name,
      1 + COALESCE((SELECT MAX(version) FROM certificates WHERE participant_id = p.id), 0), 'active',
      (SELECT snapshot_json FROM certificates WHERE id = ?6 AND participant_id = p.id AND school_id = p.school_id)
    FROM participants p WHERE p.id = ?3 AND p.school_id = ?4 AND p.attendance_status = 'confirmed'
      AND ((?6 IS NULL AND (${completedSql})) OR EXISTS (
        SELECT 1 FROM certificates old WHERE old.id = ?6 AND old.participant_id = p.id
          AND old.school_id = p.school_id AND old.status = 'revoked' AND old.revoke_reason = ?1
      ))
      AND NOT EXISTS (SELECT 1 FROM certificates WHERE participant_id = p.id AND (?5 = 1 OR status = 'active'))
    ON CONFLICT(participant_id) WHERE status = 'active' DO NOTHING`)
    .bind(replacement?.nextId ?? crypto.randomUUID(), replacement?.code ?? randomVerifyCode(), participantId, schoolId, onlyFirst ? 1 : 0, replacement?.sourceId ?? null);
}

// Participant: request/issue attendance certificate (idempotent, respects school cert_policy)
app.post('/api/participant/:token/certificate', async (c) => {
  const token = (c.req.header('x-participant-token') || c.req.param('token'));
  const bundle = await buildParticipantBundle(c.env.DB, token);
  if (!bundle) return c.json({ error: 'سجل غير موجود.' }, 404);

  if (bundle.certificate) {
    return c.json({ certificate: bundle.certificate, bundle });
  }

  if (bundle.school.mode === 'live' && bundle.school.active_stage !== 'certificate') {
    return c.json({ error: 'لم تفتح مقدمة الورشة هذه المرحلة بعد.' }, 409);
  }

  // Never issue a certificate if attendance was explicitly marked absent by presenter
  if (bundle.participant.attendance_status === 'absent') {
    return c.json(
      {
        error: 'تعذر إصدار شهادة الحضور لأن حالة الحضور مسجّلة «لم يثبت» لدى المدرّبة.',
      },
      403
    );
  }

  const dateError = certificateDateError(bundle.school);
  if (dateError) return c.json({ error: dateError }, 409);
  if (bundle.school.cert_policy === 'manual') {
    return c.json({ pendingApproval: true, error: 'تصدر مقدمة الورشة الشهادة من لوحة الحضور. يمكنكِ العودة هنا بعد الإصدار.' }, 403);
  }
  if (bundle.certificateWithdrawn) return c.json({ error: 'أُلغيت النسخة السابقة. راجعي المدرّبة لإعادة الإصدار.' }, 409);
  const demoApproval = bundle.school.is_demo && bundle.participant.attendance_status === 'pending';
  if (!demoApproval && bundle.participant.attendance_status !== 'confirmed') {
    return c.json({ pendingApproval: true, error: 'شهادة الحضور بانتظار تأكيد حضورك من مقدمة الورشة.' }, 403);
  }
  const missing = firstIncomplete(bundle);
  if (missing) return c.json({ error: 'أكملي جميع خطوات الورشة قبل إصدار الشهادة.', nextStage: missing }, 409);
  await c.env.DB.batch([
    ...(demoApproval ? [c.env.DB.prepare("UPDATE participants SET attendance_status = 'confirmed' WHERE id = ? AND attendance_status = 'pending'").bind(bundle.participant.id)] : []),
    issueCertificate(c.env.DB, bundle.participant.id, bundle.school.id, true),
  ]);
  const updated = await buildParticipantBundle(c.env.DB, token);
  if (!updated?.certificate) return c.json({ error: 'يلزم الرجوع إلى مقدمة الورشة لمراجعة إصدار الشهادة.' }, 409);
  return c.json({ certificate: updated.certificate, bundle: updated }, 201);
});

// Public QR verification endpoint — supports both attendance certificates & facilitator execution proofs (strictly NO scores or private answers!)
app.get('/api/verify/:code', async (c) => {
  const code = c.req.param('code').trim().toUpperCase();
  const row = await c.env.DB.prepare(
    `SELECT c.verify_code, c.recipient_name, c.version, c.status, c.issued_at, c.snapshot_json,
            s.workshop_title, s.school_name, s.presenter_name, s.presenter_role, s.principal_name,
            s.session_date, s.duration_minutes, s.is_demo
     FROM certificates c
     JOIN schools s ON s.id = c.school_id
     WHERE UPPER(c.verify_code) = ? LIMIT 1`
  )
    .bind(code)
    .first();

  if (row) {
    const { snapshot_json, ...fields } = row;
    const snapshot = typeof snapshot_json === 'string' ? JSON.parse(snapshot_json) : {};
    return c.json({ valid: row.status === 'active', type: 'attendance', certificate: {
      ...fields, ...snapshot, revoke_reason: row.status === 'revoked' ? 'يمكن مراجعة مقدمة الورشة للاستفسار.' : '',
    } });
  }

  // Check facilitator execution proofs (EXEC-...)
  const proof = await c.env.DB.prepare(
    `SELECT e.verify_code, e.presenter_name, e.presenter_role, e.principal_name, e.school_name,
            e.workshop_title, e.session_date,
            e.actual_duration_minutes AS duration_minutes,
            e.confirmed_attendance_count AS approved_attendance_count,
            e.status, e.revoke_reason, e.issued_at, s.is_demo
     FROM execution_proofs e
     JOIN schools s ON s.id = e.school_id
     WHERE UPPER(e.verify_code) = ? LIMIT 1`
  )
    .bind(code)
    .first();

  if (proof) {
    return c.json({
      valid: proof.status === 'active',
      type: 'execution_proof',
      certificate: {
        ...proof,
        recipient_name: proof.presenter_name,
        version: 1,
      },
    });
  }

  return c.json({ valid: false, error: 'رمز التحقق غير موجود في السجل.' }, 404);
});

// Projector view (public anonymized aggregated data only — ZERO private names or individual scores!)
app.get('/api/projector/:slug', async (c) => {
  const school = await resolveSchool(c.env.DB, c.req.param('slug'));
  if (!school) return c.json({ error: 'الورشة غير موجودة.' }, 404);

  const [participantsRes, assessmentsRes, productsRes] = await Promise.all([
    c.env.DB.prepare('SELECT warmup_challenge FROM participants WHERE school_id = ?')
      .bind(school.id)
      .all<{ warmup_challenge: string }>(),
    c.env.DB.prepare('SELECT participant_id, attempt_type, score, max_score, is_late FROM assessments WHERE school_id = ?')
      .bind(school.id)
      .all<{ participant_id: string; attempt_type: string; score: number; max_score: number; is_late: number }>(),
    c.env.DB.prepare("SELECT station_key FROM station_products WHERE school_id = ? AND status = 'saved'")
      .bind(school.id)
      .all<{ station_key: string }>(),
  ]);

  const challengeCounts: Record<string, number> = {};
  for (const p of participantsRes.results || []) {
    if (WARMUP_CHALLENGES.some(ch => ch.id === p.warmup_challenge)) {
      challengeCounts[p.warmup_challenge] = (challengeCounts[p.warmup_challenge] || 0) + 1;
    }
  }

  const stationCounts: Record<string, number> = {};
  for (const sp of productsRes.results || []) {
    stationCounts[sp.station_key] = (stationCounts[sp.station_key] || 0) + 1;
  }

  const preCount = (assessmentsRes.results || []).filter((a) => a.attempt_type === 'pre').length;
  const postCount = (assessmentsRes.results || []).filter((a) => a.attempt_type === 'post').length;

  return c.json({
    school: sanitizePublicSchool(school),
    stats: {
      totalJoined: (participantsRes.results || []).length,
      preCompleted: preCount,
      postCompleted: postCount,
      challengeCounts,
      stationCounts,
    },
  });
});

// ================= PRESENTER PORTAL API (Protected by PIN) =================

function validPin(pin: string) { return pin.length >= 6 && pin.length <= 64; }

app.use('/api/presenter/:slug/*', async (c, next) => {
  const key = await budgetKey('presenter', c.req.header('cf-connecting-ip') || 'local');
  const blocked = await c.env.DB.prepare('SELECT 1 AS blocked FROM request_budgets WHERE key = ? AND window_end > unixepoch() AND used >= 15').bind(key).first();
  if (blocked) return c.json({ error: 'تكررت محاولات الدخول. أعيدي المحاولة بعد دقائق.' }, 429);
  await next();
  if (c.res.status === 401) await reserveBudget(c.env.DB, key, 600, 15);
});

const DEMO_PRESENTER_SESSION_TTL_SECONDS = 4 * 60 * 60; // 4 hours

async function requirePresenterAuth(env: Env, slug: string, pinHeader?: string | null) {
  const school = await resolveSchool(env.DB, slug);
  if (!school) return { error: 'المدرسة غير موجودة.', status: 404 as const };
  const pin = (pinHeader || '').trim();
  if (pin && pin === school.presenter_pin) return { school };
  const secret = getOwnerSessionSecret(env);
  if (pin.includes('.')) {
    if (secret) {
      try {
        const session = await verify(pin, secret, { alg: 'HS256', aud: 'bousla-presenter' });
        const presenterEmail = ((school as SchoolConfig & { presenter_email?: string }).presenter_email || '').trim().toLowerCase();
        if (
          session.school === school.id &&
          typeof session.exp === 'number' &&
          typeof session.email === 'string' &&
          (session.email === getOwnerEmail(env) || session.email === presenterEmail)
        ) {
          return { school };
        }
        if (Number(school.is_demo) === 1 && session.demo === true && session.school === school.id && typeof session.exp === 'number') {
          return { school };
        }
      } catch { /* An invalid or expired session must use the same public error as a failed PIN. */ }
    } else if (Number(school.is_demo) === 1 && school.presenter_pin) {
      try {
        const session = await verify(pin, school.presenter_pin, { alg: 'HS256', aud: 'bousla-presenter' });
        if (session.demo === true && session.school === school.id && typeof session.exp === 'number') {
          return { school };
        }
      } catch { /* ignore */ }
    }
  }
  return { error: 'رمز الدخول أو جلسة مقدمة الورشة غير صالح. سجلي الدخول مجددًا.', status: 401 as const };
}

// Presenter: instant demo preview session (STRICTLY restricted to is_demo = 1 schools only)
app.post('/api/presenter/:slug/demo-session', async (c) => {
  const school = await resolveSchool(c.env.DB, c.req.param('slug'));
  if (!school) {
    return c.json({ error: 'المدرسة غير موجودة.' }, 404);
  }
  if (Number(school.is_demo) !== 1) {
    return c.json({ error: 'هذه الميزة متاحة لنموذج المعاينة التجريبي فقط.' }, 403);
  }

  const signingKey = getOwnerSessionSecret(c.env) || school.presenter_pin;
  const sessionToken = await sign(
    {
      aud: 'bousla-presenter',
      demo: true,
      school: school.id,
      exp: Math.floor(Date.now() / 1000) + DEMO_PRESENTER_SESSION_TTL_SECONDS,
    },
    signingKey,
    'HS256'
  );

  return c.json({
    ok: true,
    sessionToken,
    school: sanitizePublicSchool(school),
  });
});

app.get('/api/presenter/:slug/overview', async (c) => {
  const auth = await requirePresenterAuth(c.env, c.req.param('slug'), c.req.header('x-presenter-pin'));
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  const { school } = auth;

  const [participantsRes, assessmentsRes, productsRes, certsRes, satRes, followupsRes, executionProof] = await Promise.all([
    c.env.DB.prepare(`SELECT id, school_id, display_name, recovery_token, attendance_status, warmup_challenge,
      lesson_topic, grade_level, created_at, last_seen_at, (${completedSql}) AS workshop_complete
      FROM participants p WHERE school_id = ? ORDER BY created_at DESC`)
      .bind(school.id)
      .all<ParticipantRecord & { workshop_complete: number }>(),
    c.env.DB.prepare('SELECT * FROM assessments WHERE school_id = ?').bind(school.id).all<AssessmentRecord>(),
    c.env.DB.prepare('SELECT * FROM station_products WHERE school_id = ?').bind(school.id).all<StationProductRecord>(),
    c.env.DB.prepare('SELECT * FROM certificates WHERE school_id = ? ORDER BY issued_at DESC')
      .bind(school.id)
      .all<CertificateRecord>(),
    c.env.DB.prepare('SELECT * FROM satisfaction_responses WHERE school_id = ?')
      .bind(school.id)
      .all<SatisfactionRecord>(),
    c.env.DB.prepare('SELECT * FROM eligible_weekly_followups WHERE school_id = ?')
      .bind(school.id)
      .all<WeeklyFollowupRecord>(),
    c.env.DB.prepare(
      `SELECT id, school_id, verify_code, presenter_name, presenter_role, principal_name, school_name,
              workshop_title, session_date,
              actual_duration_minutes AS duration_minutes,
              confirmed_attendance_count AS approved_attendance_count,
              status, revoke_reason, issued_at
       FROM execution_proofs
       WHERE school_id = ? AND status = 'active'
       ORDER BY issued_at DESC LIMIT 1`
    )
      .bind(school.id)
      .first(),
  ]);

  const participants = participantsRes.results || [];
  const assessments = assessmentsRes.results || [];
  const products = productsRes.results || [];
  const certs = certsRes.results || [];
  const sats = satRes.results || [];
  const followups = followupsRes.results || [];

  const pairedInputs = participants.map((p) => {
    const pre = assessments.find((a) => a.participant_id === p.id && a.attempt_type === 'pre');
    const post = assessments.find((a) => a.participant_id === p.id && a.attempt_type === 'post');
    return {
      participantId: p.id,
      attendanceApproved: p.attendance_status === 'confirmed',
      pre: pre
        ? { score: pre.score, maxScore: pre.max_score, isLate: Boolean(pre.is_late), answers: safeParseAnswersJson(pre.answers_json) }
        : null,
      post: post
        ? { score: post.score, maxScore: post.max_score, answers: safeParseAnswersJson(post.answers_json) }
        : null,
    };
  });

  const impact = computePairedImpact(pairedInputs);

  const satAvg =
    sats.length > 0 ? Number((sats.reduce((acc, s) => acc + s.rating, 0) / sats.length).toFixed(2)) : null;

  const roster = participants.map((p) => {
    const pre = assessments.find((a) => a.participant_id === p.id && a.attempt_type === 'pre') || null;
    const post = assessments.find((a) => a.participant_id === p.id && a.attempt_type === 'post') || null;
    const savedStations = products
      .filter((sp) => sp.participant_id === p.id && sp.status === 'saved')
      .map((sp) => sp.station_key);
    const activeCert = certs.find((cert) => cert.participant_id === p.id && cert.status === 'active') || null;
    const sat = sats.find((s) => s.participant_id === p.id) || null;
    const followup = followups.find((f) => f.participant_id === p.id) || null;
    return {
      ...p,
      pre,
      post,
      savedStations,
      certificate: activeCert ? withSnapshot(activeCert) : null,
      has_certificate_history: certs.some(cert => cert.participant_id === p.id),
      satisfaction: sat,
      followup,
    };
  });

  const stationCounts: Record<StationKey, number> = {
    goal: 0,
    priority: 0,
    time: 0,
    classroom: 0,
    week_plan: 0,
  };
  for (const sp of products) {
    if (sp.status === 'saved' && sp.station_key in stationCounts) {
      stationCounts[sp.station_key] += 1;
    }
  }

  const challengeCounts: Record<string, number> = {};
  for (const p of participants) {
    if (p.warmup_challenge) {
      challengeCounts[p.warmup_challenge] = (challengeCounts[p.warmup_challenge] || 0) + 1;
    }
  }

  const completedAllCount = roster.filter(r => r.workshop_complete).length;

  return c.json({
    school: sanitizePublicSchool(school),
    impact,
    stationCounts,
    challengeCounts,
    completedAllCount,
    satisfaction: {
      count: sats.length,
      average: satAvg,
      notes: sats.filter((s) => s.note).map((s) => ({ rating: s.rating, note: s.note, created_at: s.created_at })),
    },
    followupsCount: followups.length,
    roster,
    certificates: certs,
    executionProof: executionProof || null,
    lastUpdatedAt: new Date().toISOString(),
  });
});

app.patch('/api/presenter/:slug/settings', async (c) => {
  const auth = await requirePresenterAuth(c.env, c.req.param('slug'), c.req.header('x-presenter-pin'));
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  const { school } = auth;

  const body = await readJsonBody<Partial<SchoolConfig> & { presenter_pin?: string; duration_minutes?: number | string }>(c);
  if (!body) return c.json({ error: 'بيانات الإعدادات غير صالحة.' }, 400);

  if (body.school_name !== undefined && body.school_name.trim().length < 2) {
    return c.json({ error: 'اسم المدرسة يجب أن يحتوي على حرفين على الأقل.' }, 400);
  }
  if (body.presenter_name !== undefined && body.presenter_name.trim().length < 2) {
    return c.json({ error: 'اسم المدرّبة يجب أن يحتوي على حرفين على الأقل.' }, 400);
  }

  let durationMinutes: number | null = null;
  if (body.duration_minutes !== undefined) {
    const parsed = parsePositiveMinutes(body.duration_minutes);
    if (parsed === null || parsed < 1) {
      return c.json({ error: 'مدة الورشة يجب أن تكون رقمًا صحيحًا بين ١ و ٢٤٠ دقيقة.' }, 400);
    }
    durationMinutes = parsed;
  }

  if (body.presenter_pin && !validPin(body.presenter_pin.trim())) return c.json({ error: 'استخدمي رمزًا خاصًا من ٦ إلى ٦٤ خانة.' }, 400);
  if (body.session_date && !validDate(body.session_date)) return c.json({ error: 'تاريخ اللقاء غير صالح.' }, 400);
  if (body.mode !== undefined && body.mode !== 'open' && body.mode !== 'live') {
    return c.json({ error: 'وضع الورشة غير صالح.' }, 400);
  }
  if (body.cert_policy !== undefined && body.cert_policy !== 'auto' && body.cert_policy !== 'manual') {
    return c.json({ error: 'سياسة الشهادات غير صالحة.' }, 400);
  }
  if (body.active_stage !== undefined && !STAGE_ORDER.includes(body.active_stage)) {
    return c.json({ error: 'المرحلة النشطة غير صالحة.' }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE schools SET
      workshop_title = COALESCE(?, workshop_title),
      school_name = COALESCE(?, school_name),
      presenter_name = COALESCE(?, presenter_name),
      presenter_role = COALESCE(?, presenter_role),
      principal_name = COALESCE(?, principal_name),
      session_date = COALESCE(?, session_date),
      duration_minutes = COALESCE(?, duration_minutes),
      logo_url = COALESCE(?, logo_url),
      mode = COALESCE(?, mode),
      active_stage = COALESCE(?, active_stage),
      cert_policy = COALESCE(?, cert_policy),
      presenter_pin = COALESCE(?, presenter_pin),
      updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      body.workshop_title !== undefined ? body.workshop_title.trim() || null : null,
      body.school_name !== undefined ? body.school_name.trim() : null,
      body.presenter_name !== undefined ? body.presenter_name.trim() : null,
      body.presenter_role !== undefined ? body.presenter_role.trim() || 'إعداد وتقديم' : null,
      body.principal_name !== undefined ? body.principal_name.trim() : null,
      body.session_date !== undefined ? body.session_date.trim() : null,
      durationMinutes,
      body.logo_url !== undefined ? body.logo_url.trim() : null,
      body.mode ?? null,
      body.active_stage ?? null,
      body.cert_policy ?? null,
      body.presenter_pin?.trim() || null,
      school.id
    )
    .run();

  const updated = await resolveSchool(c.env.DB, school.slug);
  return c.json({ ok: true, school: updated ? sanitizePublicSchool(updated) : null });
});

app.patch('/api/presenter/:slug/participants/:participantId', async (c) => {
  const auth = await requirePresenterAuth(c.env, c.req.param('slug'), c.req.header('x-presenter-pin'));
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  const { school } = auth;

  const pid = c.req.param('participantId');
  const participant = await c.env.DB.prepare('SELECT * FROM participants WHERE id = ? AND school_id = ? LIMIT 1')
    .bind(pid, school.id)
    .first<ParticipantRecord>();
  if (!participant) return c.json({ error: 'المشاركة غير موجودة في هذه المدرسة.' }, 404);

  const body = await readJsonBody<{
    attendanceStatus?: 'pending' | 'confirmed' | 'absent';
    displayName?: string;
    issueCertificate?: boolean;
  }>(c);
  if (!body) return c.json({ error: 'بيانات التحديث غير صالحة.' }, 400);

  if (body.displayName !== undefined && body.displayName.trim().length < 2) {
    return c.json({ error: 'اسم المشاركة يجب أن يحتوي على حرفين على الأقل.' }, 400);
  }
  if (
    body.attendanceStatus !== undefined &&
    !['pending', 'confirmed', 'absent'].includes(body.attendanceStatus)
  ) {
    return c.json({ error: 'حالة الحضور غير صالحة.' }, 400);
  }

  if (body.issueCertificate && body.attendanceStatus && body.attendanceStatus !== 'confirmed') {
    return c.json({ error: 'يجب تأكيد الحضور قبل إصدار الشهادة.' }, 400);
  }
  if (body.issueCertificate) {
    const issueError = newIssueError(school);
    if (issueError) return c.json({ error: issueError }, 409);
    const complete = await c.env.DB.prepare(`SELECT 1 FROM participants p WHERE p.id = ? AND p.school_id = ? AND ${completedSql}`)
      .bind(pid, school.id).first();
    if (!complete) return c.json({ error: 'لم تُكمل المشاركة جميع خطوات الورشة.' }, 409);
    if (participant.attendance_status === 'absent' && body.attendanceStatus !== 'confirmed') return c.json({ error: 'يلزم تأكيد حضور المشاركة أولًا.' }, 409);
  }
  const update = c.env.DB.prepare(`UPDATE participants SET display_name = COALESCE(?, display_name),
    attendance_status = COALESCE(?, attendance_status) WHERE id = ? AND school_id = ?`)
    .bind(body.displayName?.trim() ?? null, body.issueCertificate ? 'confirmed' : body.attendanceStatus ?? null, pid, school.id);
  const changes = await c.env.DB.batch([update, ...(body.issueCertificate ? [issueCertificate(c.env.DB, pid, school.id, false)] : [])]);
  if (body.issueCertificate && !changes[1]?.meta.changes) {
    const active = await c.env.DB.prepare("SELECT 1 FROM certificates WHERE school_id = ? AND participant_id = ? AND status = 'active'")
      .bind(school.id, pid).first();
    if (!active) return c.json({ error: 'تغيّرت بيانات المشاركة. راجعي اكتمال خطواتها وحالة الحضور.' }, 409);
  }

  return c.json({ ok: true });
});

// Presenter: manually add a participant to this school's roster
app.post('/api/presenter/:slug/participants', async (c) => {
  const auth = await requirePresenterAuth(c.env, c.req.param('slug'), c.req.header('x-presenter-pin'));
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  const { school } = auth;

  const body = await readJsonBody<{
    displayName?: string;
    attendanceStatus?: 'pending' | 'confirmed' | 'absent';
  }>(c);
  if (!body) return c.json({ error: 'بيانات المشاركة غير صالحة.' }, 400);

  const displayName = (body.displayName || '').trim();
  if (displayName.length < 2) {
    return c.json({ error: 'يرجى إدخال اسم المشاركة (حرفين على الأقل).' }, 400);
  }
  const attendanceStatus = body.attendanceStatus ?? 'confirmed';
  if (!['confirmed', 'absent', 'pending'].includes(attendanceStatus)) return c.json({ error: 'حالة الحضور غير صالحة.' }, 400);

  const id = crypto.randomUUID();
  const recoveryToken = randomToken(18);

  await c.env.DB.prepare(
    `INSERT INTO participants (id, school_id, display_name, recovery_token, attendance_status)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(id, school.id, displayName, recoveryToken, attendanceStatus)
    .run();

  return c.json({ ok: true, id, recoveryToken }, 201);
});

// Presenter: delete a participant from this school's roster (cascades assessments/products/certificates)
app.delete('/api/presenter/:slug/participants/:participantId', async (c) => {
  const auth = await requirePresenterAuth(c.env, c.req.param('slug'), c.req.header('x-presenter-pin'));
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  const { school } = auth;

  const pid = c.req.param('participantId');
  const existing = await c.env.DB.prepare('SELECT id FROM participants WHERE id = ? AND school_id = ? LIMIT 1')
    .bind(pid, school.id)
    .first();
  if (!existing) return c.json({ error: 'المشاركة غير موجودة في هذه المدرسة.' }, 404);

  await c.env.DB.prepare('DELETE FROM participants WHERE id = ? AND school_id = ?').bind(pid, school.id).run();
  return c.json({ ok: true, deletedId: pid });
});

// Presenter: bulk confirm all pending attendance for this school
app.post('/api/presenter/:slug/bulk-attendance', async (c) => {
  const auth = await requirePresenterAuth(c.env, c.req.param('slug'), c.req.header('x-presenter-pin'));
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  const { school } = auth;

  const res = await c.env.DB.prepare(
    "UPDATE participants SET attendance_status = 'confirmed' WHERE school_id = ? AND attendance_status = 'pending'"
  )
    .bind(school.id)
    .run();

  return c.json({ ok: true, updatedCount: res.meta?.changes ?? 0 });
});

// Presenter: bulk issue active attendance certificates for all confirmed participants lacking one (idempotent)
app.post('/api/presenter/:slug/bulk-certificates', async (c) => {
  const auth = await requirePresenterAuth(c.env, c.req.param('slug'), c.req.header('x-presenter-pin'));
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  const { school } = auth;

  const dateError = newIssueError(school);
  if (dateError) return c.json({ error: dateError }, 409);
  const result = await c.env.DB.prepare(`INSERT INTO certificates
    (id, participant_id, school_id, verify_code, recipient_name, version, status)
    SELECT lower(hex(randomblob(16))), p.id, p.school_id, 'BSL-' || upper(hex(randomblob(3))) || '-' || upper(hex(randomblob(4))),
      p.display_name, 1, 'active' FROM participants p WHERE p.school_id = ? AND p.attendance_status = 'confirmed'
      AND ${completedSql}
      AND NOT EXISTS (SELECT 1 FROM certificates ct WHERE ct.participant_id = p.id)`).bind(school.id).run();
  return c.json({ ok: true, issuedCount: result.meta.changes });
});

// Presenter: revoke (and optionally reissue) an attendance certificate
app.post('/api/presenter/:slug/certificates/:certId/revoke', async (c) => {
  const auth = await requirePresenterAuth(c.env, c.req.param('slug'), c.req.header('x-presenter-pin'));
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  const { school } = auth;

  const certId = c.req.param('certId');
  const cert = await c.env.DB.prepare('SELECT * FROM certificates WHERE id = ? AND school_id = ? LIMIT 1')
    .bind(certId, school.id)
    .first<CertificateRecord>();
  if (!cert) return c.json({ error: 'الشهادة غير موجودة في هذه المدرسة.' }, 404);

  const body = await readJsonBody<{ reason?: string; reissue?: boolean }>(c);
  if (!body) return c.json({ error: 'بيانات الإلغاء غير صالحة.' }, 400);
  const reason = (body.reason || 'إلغاء من لوحة المدرّبة').trim();

  if (cert.status !== 'active') return c.json({ error: 'تم إلغاء هذه النسخة من قبل.' }, 409);
  const reissuedCode = body.reissue ? randomVerifyCode() : null;
  // The marker is private to this atomic batch. A stale replacement must not undo a
  // concurrent withdrawal or leave the old certificate revoked if insertion is skipped.
  const nextId = crypto.randomUUID();
  const withdraw = c.env.DB.prepare(`UPDATE certificates SET status = 'revoked', revoke_reason = ?
    WHERE id = ? AND school_id = ? AND status = 'active'`)
    .bind(reissuedCode ? nextId : reason, cert.id, school.id);
  const changed = await c.env.DB.batch([withdraw, ...(reissuedCode ? [
    issueCertificate(c.env.DB, cert.participant_id, school.id, false, { code: reissuedCode, sourceId: cert.id, nextId }),
    c.env.DB.prepare(`UPDATE certificates SET
      status = CASE WHEN EXISTS (SELECT 1 FROM certificates WHERE id = ?1) THEN 'revoked' ELSE 'active' END,
      revoke_reason = CASE WHEN EXISTS (SELECT 1 FROM certificates WHERE id = ?1) THEN ?2 ELSE ?3 END
      WHERE id = ?4 AND school_id = ?5 AND revoke_reason = ?1`)
      .bind(nextId, reason, cert.revoke_reason ?? '', cert.id, school.id),
  ] : [])]);
  if (!changed[0].meta.changes || (reissuedCode && !changed[1]?.meta.changes)) {
    return c.json({ error: 'تغيّرت حالة الشهادة. حدّثي السجل وراجعي اعتماد الحضور.' }, 409);
  }
  return c.json({ ok: true, revokedId: cert.id, reissuedCode });
});

// Presenter: issue/refresh// Presenter: issue/refresh verifiable Facilitator Execution Proof («إثبات تنفيذ الورشة») linked to actual duration & confirmed attendance
app.post('/api/presenter/:slug/execution-proof', async (c) => {
  const auth = await requirePresenterAuth(c.env, c.req.param('slug'), c.req.header('x-presenter-pin'));
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  const { school } = auth;

  const countRow = await c.env.DB.prepare(
    "SELECT COUNT(*) as cnt FROM participants WHERE school_id = ? AND attendance_status = 'confirmed'"
  )
    .bind(school.id)
    .first<{ cnt: number }>();

  const approvedCount = Number(countRow?.cnt || 0);

  const dateError = certificateDateError(school);
  if (dateError) return c.json({ error: dateError }, 409);
  if (!approvedCount) return c.json({ error: 'أكّدي حضور مشاركة واحدة على الأقل قبل إصدار إثبات التنفيذ.' }, 409);

  // Retire the previous proof only if its replacement commits.
  const withdraw = c.env.DB.prepare(
    "UPDATE execution_proofs SET status = 'revoked', revoke_reason = 'تم إصدار نسخة محدّثة من إثبات التنفيذ' WHERE school_id = ? AND status = 'active'"
  )
    .bind(school.id);

  const id = crypto.randomUUID();
  const verifyCode = randomExecutionCode();

  const issue = c.env.DB.prepare(
    `INSERT INTO execution_proofs (
       id, school_id, verify_code, presenter_name, presenter_role, principal_name,
       school_name, workshop_title, session_date, actual_duration_minutes, confirmed_attendance_count, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`
  )
    .bind(
      id,
      school.id,
      verifyCode,
      school.presenter_name,
      school.presenter_role || 'إعداد وتقديم',
      school.principal_name || '',
      school.school_name,
      school.workshop_title,
      school.session_date || '',
      Number(school.duration_minutes) || 45,
      approvedCount
    );
  await c.env.DB.batch([withdraw, issue]);

  const created = await c.env.DB.prepare(
    `SELECT id, school_id, verify_code, presenter_name, presenter_role, principal_name, school_name,
            workshop_title, session_date,
            actual_duration_minutes AS duration_minutes,
            confirmed_attendance_count AS approved_attendance_count,
            status, revoke_reason, issued_at
     FROM execution_proofs WHERE id = ? LIMIT 1`
  )
    .bind(id)
    .first();

  return c.json({ ok: true, executionProof: created }, 201);
});

app.get('/api/presenter/:slug/export.csv', async (c) => {
  const pin = c.req.header('x-presenter-pin');
  const auth = await requirePresenterAuth(c.env, c.req.param('slug'), pin);
  if ('error' in auth) return c.json({ error: auth.error }, auth.status);
  const { school } = auth;

  if (c.req.query('scope') === 'certificates') {
    const records = await c.env.DB.prepare(`SELECT ct.* FROM certificates ct
      JOIN participants p ON p.id = ct.participant_id AND p.school_id = ct.school_id
      WHERE ct.school_id = ? AND ct.status = 'active'
      ORDER BY ct.issued_at DESC, ct.id`).bind(school.id).all<CertificateRecord>();
    const rows = records.results.map(row => ({ id: row.participant_id, certificate: withSnapshot(row) }));
    const csv = certificateList(school, rows, new URL(c.req.url).origin,
      c.req.query('delimiter') === 'semicolon' ? ';' : ',');
    if (!csv) return c.json({ error: 'لا توجد شهادات سارية في هذه المدرسة حتى الآن.' }, 404);
    return new Response(csv, { headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="bousla-${school.slug}-certificates.csv"`,
      'Cache-Control': 'no-store',
      'X-Bousla-Export': 'certificates',
    } });
  }
  const [participantsRes, assessmentsRes, certsRes, satRes] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM participants WHERE school_id = ? ORDER BY created_at ASC')
      .bind(school.id)
      .all<ParticipantRecord>(),
    c.env.DB.prepare('SELECT * FROM assessments WHERE school_id = ?').bind(school.id).all<AssessmentRecord>(),
    c.env.DB.prepare("SELECT * FROM certificates WHERE school_id = ? AND status = 'active'")
      .bind(school.id)
      .all<CertificateRecord>(),
    c.env.DB.prepare('SELECT * FROM satisfaction_responses WHERE school_id = ?')
      .bind(school.id)
      .all<SatisfactionRecord>(),
  ]);

  const headers = [
    'اسم المشاركة',
    'حالة الحضور',
    'درجة القبلي (من 4)',
    'حالة القبلي',
    'درجة البعدي (من 4)',
    'الفارق بالنقاط',
    'تقييم الرضا (من 5)',
    'رمز الشهادة',
    'تاريخ الانضمام',
  ];

  const delimiter = c.req.query('delimiter') === 'semicolon' ? ';' : ',';
  const lines = [headers.map(sanitizeCsvCell).join(delimiter)];

  for (const p of participantsRes.results || []) {
    const pre = (assessmentsRes.results || []).find((a) => a.participant_id === p.id && a.attempt_type === 'pre');
    const post = (assessmentsRes.results || []).find((a) => a.participant_id === p.id && a.attempt_type === 'post');
    const cert = (certsRes.results || []).find((ct) => ct.participant_id === p.id);
    const sat = (satRes.results || []).find((s) => s.participant_id === p.id);

    const diff = pre && !pre.is_late && post ? post.score - pre.score : '';
    const attendanceLabel =
      p.attendance_status === 'confirmed' ? 'مؤكد' : p.attendance_status === 'absent' ? 'لم يثبت' : 'قيد المراجعة';
    const preStatus = !pre ? 'لم يكمل' : pre.is_late ? 'متأخر (مستبعد)' : 'صالح';

    lines.push(
      [
        p.display_name,
        attendanceLabel,
        pre ? pre.score : '',
        preStatus,
        post ? post.score : '',
        diff,
        sat ? sat.rating : '',
        cert ? cert.verify_code : '',
        p.created_at,
      ]
        .map(sanitizeCsvCell)
        .join(delimiter)
    );
  }

  // UTF-8 BOM ensures Arabic opens cleanly in Microsoft Excel
  const csvContent = '\uFEFF' + lines.join('\r\n');
  return new Response(csvContent, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="bousla-${school.slug}-report.csv"`,
      'Cache-Control': 'no-store',
    },
  });
});

// ================= OWNER CONTROL PANEL API (Strict Google-Verified Bearer Session) =================

app.get('/api/owner/me', async (c) => {
  const session = await requireOwnerSession(c);
  if (!session) {
    return c.json({ error: 'جلسة المالك غير صالحة أو منتهية؛ يرجى تسجيل الدخول عبر Google.' }, 401);
  }
  return c.json({ ok: true, email: session.email });
});

app.get('/api/owner/schools', async (c) => {
  const session = await requireOwnerSession(c);
  if (!session) {
    return c.json({ error: 'غير مصرح؛ يرجى تسجيل الدخول بحساب المالك الموثّق عبر Google.' }, 401);
  }

  const schoolsRes = await c.env.DB.prepare(
    `SELECT s.*,
      (SELECT COUNT(*) FROM participants p WHERE p.school_id = s.id) as participants_count,
      (SELECT COUNT(*) FROM certificates ct WHERE ct.school_id = s.id AND ct.status = 'active') as certificates_count
     FROM schools s
     ORDER BY s.is_demo ASC, s.created_at DESC`
  ).all();

  return c.json({ schools: schoolsRes.results || [] });
});

app.post('/api/owner/schools', async (c) => {
  const session = await requireOwnerSession(c);
  if (!session) {
    return c.json({ error: 'غير مصرح؛ يرجى تسجيل الدخول بحساب المالك الموثّق عبر Google.' }, 401);
  }

  const body = await c.req
    .json<{
      slug?: string;
      join_code?: string;
      school_name?: string;
      presenter_name?: string;
      presenter_role?: string;
      presenter_email?: string;
      principal_name?: string;
      workshop_title?: string;
      session_date?: string;
      duration_minutes?: number;
      presenter_pin?: string;
      mode?: 'open' | 'live';
      cert_policy?: 'auto' | 'manual';
      is_active?: number | boolean;
    }>()
    .catch(() => null);

  if (!body) {
    return c.json({ error: 'بيانات الطلب غير صالحة.' }, 400);
  }

  if (body.session_date && !validDate(body.session_date.trim())) return c.json({ error: 'تاريخ اللقاء غير صالح.' }, 400);
  const schoolName = (body.school_name || '').trim();
  const presenterName = (body.presenter_name || '').trim();
  if (schoolName.length < 2 || presenterName.length < 2) {
    return c.json({ error: 'يرجى تعبئة اسم المدرسة واسم مقدمة الورشة (حرفين على الأقل لكل منهما).' }, 400);
  }

  const slug = sanitizeSlug(body.slug);
  const rawJoinCode = (body.join_code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const joinCode = rawJoinCode.length >= 3 ? rawJoinCode : randomJoinCode();

  const presenterEmail = (body.presenter_email || '').trim().toLowerCase();
  const presenterPin = (body.presenter_pin || '').trim() || randomToken(8);
  if (!validPin(presenterPin)) return c.json({ error: 'استخدمي رمزًا خاصًا من ٦ إلى ٦٤ خانة.' }, 400);
  const workshopTitle = (body.workshop_title || '').trim() || 'البوصلة التربوية: أسرار إدارة الوقت والصف';
  const presenterRole = (body.presenter_role || '').trim() || 'إعداد وتقديم';
  const principalName = (body.principal_name || '').trim();
  const sessionDate = (body.session_date || '').trim();
  let durationMinutes = 45;
  if (body.duration_minutes !== undefined && body.duration_minutes !== null && String(body.duration_minutes).trim() !== '') {
    const parsedDuration = parsePositiveMinutes(body.duration_minutes as number | string);
    if (parsedDuration === null || parsedDuration < 1) {
      return c.json({ error: 'مدة الورشة يجب أن تكون رقمًا صحيحًا بين ١ و ٢٤٠ دقيقة.' }, 400);
    }
    durationMinutes = parsedDuration;
  }
  const mode = body.mode === 'live' ? 'live' : 'open';
  const certPolicy = body.cert_policy === 'auto' ? 'auto' : 'manual';
  const isActive = body.is_active === undefined ? 1 : body.is_active ? 1 : 0;

  const existingSlug = await c.env.DB.prepare('SELECT id FROM schools WHERE LOWER(slug) = LOWER(?) LIMIT 1')
    .bind(slug)
    .first<{ id: string }>();
  if (existingSlug) {
    return c.json({ error: `الرابط المختصر (${slug}) مستخدم بالفعل لمدرسة أخرى؛ يرجى اختيار رابط مختلف.` }, 409);
  }

  const existingCode = await c.env.DB.prepare('SELECT id FROM schools WHERE LOWER(join_code) = LOWER(?) LIMIT 1')
    .bind(joinCode)
    .first<{ id: string }>();
  if (existingCode) {
    return c.json({ error: `رمز الدخول (${joinCode}) مستخدم بالفعل لمدرسة أخرى؛ يرجى اختيار رمز مختلف.` }, 409);
  }

  try {
    const id = `school-${crypto.randomUUID().slice(0, 8)}`;
    await c.env.DB.prepare(
      `INSERT INTO schools (
        id, slug, join_code, workshop_title, school_name, presenter_name, presenter_role,
        presenter_email, principal_name, session_date, duration_minutes, mode, cert_policy,
        presenter_pin, is_demo, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
      .bind(
        id,
        slug,
        joinCode,
        workshopTitle,
        schoolName,
        presenterName,
        presenterRole,
        presenterEmail,
        principalName,
        sessionDate,
        durationMinutes,
        mode,
        certPolicy,
        presenterPin,
        isActive
      )
      .run();

    const created = await fetchOwnerSchoolById(c.env.DB, id);
    return c.json({ ok: true, school: created }, 201);
  } catch {
    return c.json({ error: 'تعذر إنشاء المدرسة؛ يرجى التحقق من عدم تكرار الرابط المختصر أو رمز الدخول.' }, 409);
  }
});

app.patch('/api/owner/schools/:id', async (c) => {
  const session = await requireOwnerSession(c);
  if (!session) {
    return c.json({ error: 'غير مصرح؛ يرجى تسجيل الدخول بحساب المالك الموثّق عبر Google.' }, 401);
  }

  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT id FROM schools WHERE id = ? LIMIT 1')
    .bind(id)
    .first<{ id: string }>();
  if (!existing) {
    return c.json({ error: 'المدرسة غير موجودة.' }, 404);
  }

  const body = await c.req
    .json<{
      workshop_title?: string;
      school_name?: string;
      presenter_name?: string;
      presenter_role?: string;
      presenter_email?: string;
      principal_name?: string;
      session_date?: string;
      duration_minutes?: number;
      presenter_pin?: string;
      mode?: 'open' | 'live';
      cert_policy?: 'auto' | 'manual';
      is_active?: number | boolean;
    }>()
    .catch(() => null);

  if (!body) {
    return c.json({ error: 'بيانات التحديث غير صالحة.' }, 400);
  }

  if (body.school_name !== undefined && body.school_name.trim().length < 2) {
    return c.json({ error: 'اسم المدرسة يجب أن يحتوي على حرفين على الأقل.' }, 400);
  }
  if (body.presenter_name !== undefined && body.presenter_name.trim().length < 2) {
    return c.json({ error: 'اسم مقدمة الورشة يجب أن يحتوي على حرفين على الأقل.' }, 400);
  }

  const workshopTitle = body.workshop_title !== undefined ? body.workshop_title.trim() || null : null;
  const schoolName = body.school_name !== undefined ? body.school_name.trim() : null;
  const presenterName = body.presenter_name !== undefined ? body.presenter_name.trim() : null;
  const presenterRole = body.presenter_role !== undefined ? body.presenter_role.trim() || 'إعداد وتقديم' : null;
  const presenterEmail = body.presenter_email !== undefined ? body.presenter_email.trim().toLowerCase() : null;
  const principalName = body.principal_name !== undefined ? body.principal_name.trim() : null;
  const sessionDate = body.session_date !== undefined ? body.session_date.trim() : null;
  if (sessionDate && !validDate(sessionDate)) return c.json({ error: 'تاريخ اللقاء غير صالح.' }, 400);
  let durationMinutes: number | null = null;
  if (body.duration_minutes !== undefined) {
    const parsedDuration = parsePositiveMinutes(body.duration_minutes as number | string);
    if (parsedDuration === null || parsedDuration < 1) {
      return c.json({ error: 'مدة الورشة يجب أن تكون رقمًا صحيحًا بين ١ و ٢٤٠ دقيقة.' }, 400);
    }
    durationMinutes = parsedDuration;
  }
  const presenterPin = body.presenter_pin !== undefined ? body.presenter_pin.trim() || null : null;
  if (presenterPin && !validPin(presenterPin)) return c.json({ error: 'استخدمي رمزًا خاصًا من ٦ إلى ٦٤ خانة.' }, 400);
  const mode = body.mode === 'open' || body.mode === 'live' ? body.mode : null;
  const certPolicy = body.cert_policy === 'auto' || body.cert_policy === 'manual' ? body.cert_policy : null;
  const isActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : null;

  await c.env.DB.prepare(
    `UPDATE schools SET
      workshop_title = COALESCE(?, workshop_title),
      school_name = COALESCE(?, school_name),
      presenter_name = COALESCE(?, presenter_name),
      presenter_role = COALESCE(?, presenter_role),
      presenter_email = COALESCE(?, presenter_email),
      principal_name = COALESCE(?, principal_name),
      session_date = COALESCE(?, session_date),
      duration_minutes = COALESCE(?, duration_minutes),
      presenter_pin = COALESCE(?, presenter_pin),
      mode = COALESCE(?, mode),
      cert_policy = COALESCE(?, cert_policy),
      is_active = COALESCE(?, is_active),
      updated_at = datetime('now')
     WHERE id = ?`
  )
    .bind(
      workshopTitle,
      schoolName,
      presenterName,
      presenterRole,
      presenterEmail,
      principalName,
      sessionDate,
      durationMinutes,
      presenterPin,
      mode,
      certPolicy,
      isActive,
      id
    )
    .run();

  const updated = await fetchOwnerSchoolById(c.env.DB, id);
  return c.json({ ok: true, school: updated });
});

app.delete('/api/owner/schools/:id', async (c) => {
  const session = await requireOwnerSession(c);
  if (!session) {
    return c.json({ error: 'غير مصرح؛ يرجى تسجيل الدخول بحساب المالك الموثّق عبر Google.' }, 401);
  }

  const id = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT id, slug, is_demo FROM schools WHERE id = ? LIMIT 1')
    .bind(id)
    .first<{ id: string; slug: string; is_demo: number }>();

  if (!existing) {
    return c.json({ error: 'المدرسة غير موجودة.' }, 404);
  }
  if (
    existing.is_demo === 1 ||
    existing.id === 'school-demo' ||
    existing.slug === 'demo' ||
    existing.id === 'school-taif-21' ||
    existing.slug === 'taif-21'
  ) {
    return c.json({ error: 'لا يمكن حذف هذه المدرسة الأساسية المحمية.' }, 400);
  }

  await c.env.DB.prepare('DELETE FROM schools WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Dynamic White-Label WhatsApp / Open Graph preview for every school link (/s/:slug)
// Uses og-school.jpg (NO Upgrade logo!) and injects the school's own name & presenter!
app.get('/s/:slug', async (c) => {
  if (!c.env.ASSETS) {
    return c.notFound();
  }
  const indexUrl = new URL('/index.html', c.req.url);
  const assetRes = await c.env.ASSETS.fetch(indexUrl);
  let html = await assetRes.text();

  const record = await resolveSchool(c.env.DB, c.req.param('slug'));
  const school = record?.is_active ? record : null;
  const origin = new URL(c.req.url).origin;
  const schoolOgImage = `${origin}/media/og-school.jpg`;

  const ogTitle = school
    ? `${school.workshop_title} — ${school.school_name}`
    : 'البوصلة التربوية: أسرار إدارة الوقت والصف';
  const ogDesc = school
    ? `ورشة تفاعلية قصيرة (${durationLabel(school.duration_minutes)}) • ${school.presenter_role}: أ. ${school.presenter_name} • تتضمن قياس الأثر، بوصلة حصتي، وشهادة حضور بـ QR.`
    : 'ورشة تفاعلية قصيرة للمعلمات تتضمن قياس الأثر وشهادة حضور بـ QR.';

  html = html
    .replace(/(<meta property="og:image:width" content=")\d+"/, (_, prefix) => prefix + '1344"')
    .replace(/(<meta property="og:image:height" content=")\d+"/, (_, prefix) => prefix + '756"')
    .replace(/<meta name="description" content="[^"]*" \/>/, () => `<meta name="description" content="${escapeHtmlAttr(ogDesc)}" />`)
    .replace(/<title>.*?<\/title>/, () => `<title>${escapeHtmlAttr(ogTitle)}</title>`)
    .replace(/https:\/\/bousla\.upgrade-nafes\.top\/media\/og-public\.jpg/g, schoolOgImage)
    .replace(
      /<meta property="og:title" content="[^"]*" \/>/,
      () => `<meta property="og:title" content="${escapeHtmlAttr(ogTitle)}" />`
    )
    .replace(
      /<meta property="og:description" content="[^"]*" \/>/,
      () => `<meta property="og:description" content="${escapeHtmlAttr(ogDesc)}" />`
    )
    .replace(
      /<meta name="twitter:title" content="[^"]*" \/>/,
      () => `<meta name="twitter:title" content="${escapeHtmlAttr(ogTitle)}" />`
    )
    .replace(
      /<meta name="twitter:description" content="[^"]*" \/>/,
      () => `<meta name="twitter:description" content="${escapeHtmlAttr(ogDesc)}" />`
    );

  return new Response(html, {
    status: school ? 200 : 404,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
      ...(school ? {} : { 'X-Robots-Tag': 'noindex' }),
    },
  });
});

export default app;
