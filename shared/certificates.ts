import { sanitizeCsvCell } from './analytics';
import type { CertificateRecord, SchoolConfig } from './types';

export function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

// The server remains authoritative. Apply the same rule to new requests in the UI.
export function certificateDateError(school: Pick<SchoolConfig, 'is_demo' | 'session_date'>, now = Date.now()) {
  if (school.is_demo) return '';
  if (!validDate(school.session_date))
    return 'يرجى أن تثبّت مقدمة الورشة تاريخ اللقاء الفعلي في الإعدادات قبل إصدار الوثيقة.';
  const todayInRiyadh = new Date(now + 3 * 3600000).toISOString().slice(0, 10);
  return school.session_date > todayInRiyadh
    ? `يبدأ إصدار الشهادات في ${school.session_date} بتوقيت الرياض، بعد اعتماد الحضور.`
    : '';
}

// Keep only printable fields. Never pass a private resume link or a participant profile to the renderer.
export function certificateData(school: SchoolConfig, cert: CertificateRecord, origin: string) {
  if (cert.status !== 'active' || cert.school_id !== school.id || !cert.verify_code) return null;
  const session = { ...school, ...cert.session_snapshot };
  return {
    name: cert.recipient_name,
    code: cert.verify_code,
    url: new URL('/verify/' + encodeURIComponent(cert.verify_code), origin).href,
    demo: Boolean(school.is_demo || session.is_demo),
    school: session.school_name,
    title: session.workshop_title,
    sessionDate: session.session_date,
    minutes: session.duration_minutes,
    presenter: session.presenter_name,
    role: session.presenter_role,
    principal: session.principal_name,
  };
}

export type CertificateData = NonNullable<ReturnType<typeof certificateData>>;

export function certificateList(
  school: SchoolConfig,
  roster: { id: string; certificate: CertificateRecord | null }[],
  origin: string,
  separator: ',' | ';',
) {
  const rows = [['اسم المشاركة', 'رقم الشهادة', 'تاريخ الورشة', 'الإصدار', 'رابط التحقق']];
  for (const { id, certificate } of roster) {
    if (!certificate || id !== certificate.participant_id) continue;
    const data = certificateData(school, certificate, origin);
    if (data) rows.push([data.name, data.code, data.sessionDate, String(certificate.version), data.url]);
  }
  if (rows.length === 1) return null;
  return '\uFEFF' + rows.map((row) => row.map(sanitizeCsvCell).join(separator)).join('\r\n') + '\r\n';
}

export interface CertificateRow {
  id: string;
  display_name: string;
  certificate: CertificateRecord | null;
  attendance_status: 'confirmed' | 'absent' | 'pending';
  workshop_complete: number;
  has_certificate_history: boolean;
}

export function certificateGroup(row: CertificateRow) {
  if (row.certificate?.status === 'active') return 'active';
  if (row.has_certificate_history) return 'withdrawn';
  if (row.attendance_status === 'absent') return 'absent';
  if (!row.workshop_complete) return 'incomplete';
  return row.attendance_status === 'pending' ? 'pending' : 'confirmed';
}

export function sessionDiffers(school: SchoolConfig, rows: CertificateRow[]) {
  return rows.some(({ id, certificate: cert }) => {
    if (!cert || cert.status !== 'active' || cert.participant_id !== id || cert.school_id !== school.id) return false;
    const previous = cert.session_snapshot;
    return (previous?.duration_minutes != null && previous.duration_minutes !== school.duration_minutes) ||
      (previous?.session_date != null && previous.session_date !== school.session_date);
  });
}
