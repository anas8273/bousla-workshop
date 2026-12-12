-- البوصلة التربوية: المخطط الأساسي لقاعدة البيانات المعزولة (White-Label Multi-School)

CREATE TABLE IF NOT EXISTS schools (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  join_code TEXT NOT NULL UNIQUE,
  workshop_title TEXT NOT NULL DEFAULT 'البوصلة التربوية: أسرار إدارة الوقت والصف',
  school_name TEXT NOT NULL,
  presenter_name TEXT NOT NULL,
  presenter_role TEXT NOT NULL DEFAULT 'إعداد وتقديم',
  principal_name TEXT NOT NULL DEFAULT '',
  session_date TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL DEFAULT 45,
  logo_url TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'open' CHECK (mode IN ('open', 'live')),
  active_stage TEXT NOT NULL DEFAULT 'warmup',
  cert_policy TEXT NOT NULL DEFAULT 'auto' CHECK (cert_policy IN ('auto', 'manual')),
  presenter_pin TEXT NOT NULL DEFAULT '2030',
  is_demo INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS participants (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  recovery_token TEXT NOT NULL UNIQUE,
  attendance_status TEXT NOT NULL DEFAULT 'pending' CHECK (attendance_status IN ('pending', 'confirmed', 'absent')),
  warmup_challenge TEXT NOT NULL DEFAULT '',
  lesson_topic TEXT NOT NULL DEFAULT '',
  grade_level TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_participants_school ON participants(school_id);
CREATE INDEX IF NOT EXISTS idx_participants_token ON participants(recovery_token);

CREATE TABLE IF NOT EXISTS assessments (
  id TEXT PRIMARY KEY,
  participant_id TEXT NOT NULL,
  school_id TEXT NOT NULL,
  attempt_type TEXT NOT NULL CHECK (attempt_type IN ('pre', 'post', 'practice')),
  question_set_version TEXT NOT NULL DEFAULT 'v1-4q',
  answers_json TEXT NOT NULL,
  score INTEGER NOT NULL,
  max_score INTEGER NOT NULL DEFAULT 4,
  is_late INTEGER NOT NULL DEFAULT 0,
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE,
  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_assessments_participant ON assessments(participant_id, attempt_type);
CREATE INDEX IF NOT EXISTS idx_assessments_school ON assessments(school_id, attempt_type);

CREATE TABLE IF NOT EXISTS station_products (
  id TEXT PRIMARY KEY,
  participant_id TEXT NOT NULL,
  school_id TEXT NOT NULL,
  station_key TEXT NOT NULL CHECK (station_key IN ('goal', 'priority', 'time', 'classroom', 'week_plan')),
  data_json TEXT NOT NULL,
  self_check_json TEXT NOT NULL DEFAULT '{}',
  ai_feedback TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'saved')),
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (participant_id, station_key),
  FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE,
  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_station_products_school ON station_products(school_id, station_key);

CREATE TABLE IF NOT EXISTS certificates (
  id TEXT PRIMARY KEY,
  participant_id TEXT NOT NULL,
  school_id TEXT NOT NULL,
  verify_code TEXT NOT NULL UNIQUE,
  recipient_name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  revoke_reason TEXT NOT NULL DEFAULT '',
  issued_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE,
  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_certificates_participant ON certificates(participant_id, status);
CREATE INDEX IF NOT EXISTS idx_certificates_verify ON certificates(verify_code);

CREATE TABLE IF NOT EXISTS satisfaction_responses (
  id TEXT PRIMARY KEY,
  participant_id TEXT NOT NULL UNIQUE,
  school_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE,
  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS weekly_followups (
  id TEXT PRIMARY KEY,
  participant_id TEXT NOT NULL UNIQUE,
  school_id TEXT NOT NULL,
  applications_count INTEGER NOT NULL DEFAULT 0,
  observation TEXT NOT NULL DEFAULT '',
  barrier TEXT NOT NULL DEFAULT '',
  next_adjustment TEXT NOT NULL DEFAULT '',
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE,
  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
);
