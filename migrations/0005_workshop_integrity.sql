-- Preserve the first official attempt; keep earlier duplicate submissions as practice.
WITH ordered AS (
  SELECT id, row_number() OVER (
    PARTITION BY participant_id, attempt_type ORDER BY submitted_at, rowid
  ) AS position FROM assessments WHERE attempt_type IN ('pre', 'post')
)
UPDATE assessments SET attempt_type = 'practice' WHERE id IN (SELECT id FROM ordered WHERE position > 1);
CREATE UNIQUE INDEX one_official_attempt ON assessments(participant_id, attempt_type)
WHERE attempt_type IN ('pre', 'post');

WITH ordered AS (
  SELECT id, row_number() OVER (
    PARTITION BY participant_id ORDER BY version DESC, issued_at DESC, rowid DESC
  ) AS position FROM certificates WHERE status = 'active'
)
UPDATE certificates SET status = 'revoked', revoke_reason = 'توجد نسخة أحدث'
WHERE id IN (SELECT id FROM ordered WHERE position > 1);
CREATE UNIQUE INDEX one_active_certificate ON certificates(participant_id) WHERE status = 'active';

ALTER TABLE certificates ADD COLUMN snapshot_json TEXT;
CREATE TRIGGER snapshot_certificate AFTER INSERT ON certificates WHEN NEW.snapshot_json IS NULL BEGIN
  UPDATE certificates SET snapshot_json = (
    SELECT json_object('workshop_title', workshop_title, 'school_name', school_name,
      'presenter_name', presenter_name, 'presenter_role', presenter_role, 'principal_name', principal_name,
      'session_date', session_date, 'duration_minutes', duration_minutes, 'is_demo', is_demo)
    FROM schools WHERE id = NEW.school_id
  ) WHERE id = NEW.id;
END;

-- Keep the verification record consistent with attendance and corrected names in one transaction.
CREATE TRIGGER withdraw_unconfirmed_certificate AFTER UPDATE OF attendance_status ON participants
WHEN NEW.attendance_status <> 'confirmed' AND NEW.attendance_status <> OLD.attendance_status BEGIN
  UPDATE certificates SET status = 'revoked', revoke_reason = 'تم تعديل اعتماد الحضور'
  WHERE participant_id = NEW.id AND status = 'active';
END;

CREATE TRIGGER rename_active_certificate AFTER UPDATE OF display_name ON participants
WHEN NEW.display_name <> OLD.display_name AND NEW.attendance_status = 'confirmed'
AND EXISTS (SELECT 1 FROM certificates WHERE participant_id = NEW.id AND status = 'active') BEGIN
  UPDATE certificates SET status = 'revoked', revoke_reason = 'تصحيح اسم المشاركة'
  WHERE participant_id = NEW.id AND status = 'active';
  INSERT INTO certificates(id, participant_id, school_id, verify_code, recipient_name, version, status, snapshot_json)
  SELECT lower(hex(randomblob(16))), NEW.id, NEW.school_id,
    'BSL-' || upper(hex(randomblob(3))) || '-' || upper(hex(randomblob(4))),
    NEW.display_name, version + 1, 'active', snapshot_json
  FROM certificates WHERE participant_id = NEW.id ORDER BY version DESC, rowid DESC LIMIT 1;
END;

-- The owner portal shows the new PIN. A demo roster can also contain private recovery links.
UPDATE schools SET presenter_pin = lower(hex(randomblob(8))) WHERE presenter_pin IN ('2030', '1234', '');

CREATE TABLE request_budgets (
  key TEXT PRIMARY KEY,
  window_end INTEGER NOT NULL,
  used INTEGER NOT NULL
);
CREATE INDEX request_budget_expiry ON request_budgets(window_end);
