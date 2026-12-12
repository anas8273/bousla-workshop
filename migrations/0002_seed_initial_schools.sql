-- تهيئة نسخة المعاينة التجارية النظيفة + النسخة المعزولة الأولى للأستاذة نجود عيضة المالكي

INSERT OR IGNORE INTO schools (
  id, slug, join_code, workshop_title, school_name, presenter_name, presenter_role,
  principal_name, session_date, duration_minutes, mode, active_stage, cert_policy,
  presenter_pin, is_demo, is_active
) VALUES
(
  'school-demo',
  'demo',
  'DEMO26',
  'البوصلة التربوية: أسرار إدارة الوقت والصف',
  'نموذج معاينة تجاري — بوابة المدارس',
  'مقدمة الورشة (نموذج معاينة)',
  'إعداد وتقديم',
  'مديرة المدرسة (نموذج معاينة)',
  '',
  45,
  'open',
  'warmup',
  'auto',
  '1234',
  1,
  1
),
(
  'school-taif-21',
  'taif-21',
  'TAIF21',
  'البوصلة التربوية: أسرار إدارة الوقت والصف',
  'الابتدائية الحادية والعشرون بالطائف',
  'نجود عيضة المالكي',
  'إعداد وتقديم',
  'بدرية الغامدي',
  '',
  45,
  'open',
  'warmup',
  'auto',
  '2030',
  0,
  1
);
