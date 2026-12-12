-- إثبات تنفيذ الورشة لمقدمة الورشة (منفصل عن شهادات حضور المشاركات)

CREATE TABLE IF NOT EXISTS execution_proofs (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  verify_code TEXT NOT NULL UNIQUE,
  presenter_name TEXT NOT NULL,
  presenter_role TEXT NOT NULL DEFAULT 'إعداد وتقديم',
  school_name TEXT NOT NULL,
  principal_name TEXT NOT NULL DEFAULT '',
  workshop_title TEXT NOT NULL,
  session_date TEXT NOT NULL DEFAULT '',
  actual_duration_minutes INTEGER NOT NULL DEFAULT 45,
  confirmed_attendance_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  revoke_reason TEXT NOT NULL DEFAULT '',
  issued_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_execution_proofs_school ON execution_proofs(school_id, status);
CREATE INDEX IF NOT EXISTS idx_execution_proofs_verify ON execution_proofs(verify_code);
