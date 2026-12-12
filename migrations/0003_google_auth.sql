-- إضافة دعم تسجيل الدخول عبر جوجل للمعلمات والمقدمات

ALTER TABLE participants ADD COLUMN google_sub TEXT NOT NULL DEFAULT '';
ALTER TABLE participants ADD COLUMN email TEXT NOT NULL DEFAULT '';
ALTER TABLE participants ADD COLUMN avatar_url TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_participants_google ON participants(school_id, google_sub);

ALTER TABLE schools ADD COLUMN presenter_email TEXT NOT NULL DEFAULT '';
