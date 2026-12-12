import { describe, expect, it } from 'vitest';
import { sessionDiffers, certificateGroup, type CertificateRow, certificateData, certificateDateError, certificateList } from '../shared/certificates';
import type { SchoolConfig, CertificateRecord } from '../shared/types';
import { preparePdf } from '../src/lib/certificateFiles';
import { PDFDocument } from 'pdf-lib';
import QRCode from 'qrcode';

const school = {
  id: 'alpha',
  school_name: 'المدرسة',
  session_date: '2026-12-13',
  duration_minutes: 2,
  is_demo: 0,
  presenter_name: 'مقدمة الورشة',
  principal_name: 'المديرة',
  presenter_role: 'تقديم',
  workshop_title: 'البوصلة التربوية',
} as SchoolConfig;
const certificate: CertificateRecord = {
  id: 'test',
  school_id: 'alpha',
  participant_id: 'p',
  status: 'active',
  verify_code: 'BSL-ABC-1234',
  recipient_name: 'اسم المشاركة',
  version: 2,
  issued_at: '2026-12-01',
  revoke_reason: '',
  session_snapshot: { session_date: '2026-12-01', duration_minutes: 45 },
};
const origin = 'https://school.example';
const data = certificateData(school, certificate, origin)!;

describe('certificate downloads', () => {
  it('preserves the attendance snapshot and keeps the verification URL independent of resume tokens', () => {
    expect(data).toMatchObject({
      sessionDate: '2026-12-01',
      minutes: 45,
      code: certificate.verify_code,
      url: origin + '/verify/BSL-ABC-1234',
    });
    expect(QRCode.create(data.url).modules.size).toBeGreaterThan(20);
    expect(certificateData(school, { ...certificate, status: 'revoked' }, origin)).toBeNull();
    expect(certificateData(school, { ...certificate, school_id: 'other' }, origin)).toBeNull();
    expect(certificateData({ ...school, is_demo: 1 }, certificate, origin)?.demo).toBe(true);
  });
  it('compares session dates at Riyadh midnight for issuance only', () => {
    expect(certificateDateError(school, Date.parse('2026-12-12T20:59:59Z'))).toContain('2026-12-13');
    expect(certificateDateError(school, Date.parse('2026-12-12T21:00:00Z'))).toBe('');
    expect(certificateDateError({ ...school, session_date: '2026-02-31' })).not.toBe('');
    expect(certificateDateError({ ...school, is_demo: 1, session_date: '' })).toBe('');
  });
  it('exports only active matching records and safely quotes spreadsheet cells without personal links', () => {
    const csv = certificateList(
      school,
      [
        { id: 'p', certificate: { ...certificate, recipient_name: ' =1+2"' } },
        {
          id: 'q',
          certificate: { ...certificate, participant_id: 'q', school_id: 'beta', verify_code: 'OTHER' },
        },
        { id: 'p', certificate: { ...certificate, status: 'revoked', verify_code: 'REVOKED' } },
        { id: 'q', certificate: { ...certificate, verify_code: 'MISMATCH' } },
        { id: 'p', certificate: null },
      ],
      origin,
      ';',
    )!;
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(`"\' =1+2""";"BSL-ABC-1234";"2026-12-01";"2";"${data.url}"`);
    expect(csv).not.toMatch(/OTHER|REVOKED|MISMATCH|resume|score/);
    expect(certificateList(school, [], origin, ',')).toBeNull();
  });
  it('produces an actual single landscape A4 PDF with a public verification link', async () => {
    // A minimal JPEG header with one component, read by the PDF embedder.
    const jpeg = new Blob([new Uint8Array([255, 216, 255, 192, 0, 11, 8, 0, 1, 0, 1, 1, 1, 17, 0, 255, 217])], {
      type: 'image/jpeg',
    });
    const blob = await preparePdf(jpeg, data);
    expect(blob.type).toBe('application/pdf');
    const pdf = await PDFDocument.load(await blob.arrayBuffer());
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(841.89, 0);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(595.28, 0);
    expect(pdf.getPage(0).node.Annots()?.size()).toBe(1);
    expect(pdf.getTitle()).toContain(certificate.verify_code);
  });
  it('classifies the roster without counting a withdrawn or existing certificate as a new one', () => {
    const p: CertificateRow = {id:'p',display_name:'تجربة',workshop_complete:1,attendance_status:'pending',certificate:null,has_certificate_history:false};
    expect(certificateGroup(p)).toBe('pending');
    expect(certificateGroup({...p,attendance_status:'confirmed'})).toBe('confirmed');
    expect(certificateGroup({...p,attendance_status:'absent'})).toBe('absent');
    expect(certificateGroup({...p,workshop_complete:0})).toBe('incomplete');
    expect(certificateGroup({...p,has_certificate_history:true})).toBe('withdrawn');
    expect(certificateGroup({...p,certificate,has_certificate_history:true,workshop_complete:0})).toBe('active');
  });
  it('warns only on a genuine discrepancy within the current school, even for a blank historical date', () => {
    const row: CertificateRow = {id:'p', display_name:'تجربة', attendance_status:'confirmed',workshop_complete:0,has_certificate_history:true,certificate};
    expect(sessionDiffers(school,[row])).toBe(true);
    expect(sessionDiffers(school,[{...row,certificate:{...certificate,session_snapshot:{session_date:''}}}])).toBe(true);
    expect(sessionDiffers(school,[{...row,certificate:{...certificate,school_id:'beta'}}])).toBe(false);
    expect(sessionDiffers(school,[{...row,certificate:{...certificate,session_snapshot:school}}])).toBe(false);
  });
});
