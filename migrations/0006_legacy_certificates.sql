-- Older certificates did not retain a copy of the session. Freeze the metadata available at upgrade.
UPDATE certificates SET snapshot_json = (
  SELECT json_object('workshop_title', s.workshop_title, 'school_name', s.school_name,
    'presenter_name', s.presenter_name, 'presenter_role', s.presenter_role, 'principal_name', s.principal_name,
    'session_date', s.session_date, 'duration_minutes', s.duration_minutes, 'is_demo', s.is_demo)
  FROM schools s WHERE s.id = certificates.school_id
) WHERE snapshot_json IS NULL;

UPDATE certificates SET status = 'revoked', revoke_reason = 'حالة الحضور مسجلة لم يثبت'
WHERE status = 'active' AND EXISTS (
  SELECT 1 FROM participants p WHERE p.id = certificates.participant_id AND p.attendance_status = 'absent'
);

-- School slugs and join codes share one resolver. Reject new ambiguous identifiers.
CREATE TRIGGER disallow_ambiguous_school_identifiers BEFORE INSERT ON schools
WHEN EXISTS (
  SELECT 1 FROM schools WHERE lower(slug) IN (lower(NEW.slug), lower(NEW.join_code))
    OR lower(join_code) IN (lower(NEW.slug), lower(NEW.join_code))
) BEGIN
  SELECT RAISE(ABORT, 'duplicate school identifier');
END;
