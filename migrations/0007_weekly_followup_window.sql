-- Anchor the week once. Subsequent plan edits do not restart the participant's waiting period.
CREATE TABLE weekly_followup_windows (
  participant_id TEXT PRIMARY KEY REFERENCES participants(id) ON DELETE CASCADE,
  available_on TEXT NOT NULL
);
CREATE VIEW saved_plan_followup_dates AS
  SELECT sp.participant_id, CASE WHEN s.is_demo = 1 THEN date(sp.updated_at, '+3 hours')
    ELSE date(max(date(sp.updated_at, '+3 hours'), coalesce(date(s.session_date), '')), '+7 days')
  END AS available_on
  FROM station_products sp JOIN schools s ON s.id = sp.school_id
  WHERE sp.station_key = 'week_plan' AND sp.status = 'saved';

INSERT INTO weekly_followup_windows SELECT participant_id, available_on FROM saved_plan_followup_dates;
CREATE TRIGGER start_followup_on_insert AFTER INSERT ON station_products
WHEN NEW.station_key = 'week_plan' AND NEW.status = 'saved' BEGIN
  INSERT OR IGNORE INTO weekly_followup_windows SELECT participant_id, available_on
  FROM saved_plan_followup_dates WHERE participant_id = NEW.participant_id;
END;
CREATE TRIGGER start_followup_on_save AFTER UPDATE ON station_products
WHEN NEW.station_key = 'week_plan' AND NEW.status = 'saved' BEGIN
  INSERT OR IGNORE INTO weekly_followup_windows SELECT participant_id, available_on
  FROM saved_plan_followup_dates WHERE participant_id = NEW.participant_id;
END;
CREATE VIEW eligible_weekly_followups AS
  SELECT f.* FROM weekly_followups f JOIN weekly_followup_windows w ON w.participant_id = f.participant_id
  WHERE date(f.submitted_at, '+3 hours') >= w.available_on;
