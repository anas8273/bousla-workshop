import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import QRCode from 'qrcode';
import { toPng } from 'html-to-image';
import { Award, Download, Printer, Star, CheckCircle2, Edit3, Clock, Copy, Check } from 'lucide-react';
import type { ParticipantBundle } from '../../shared/types';
import { soundEngine } from '../lib/sound';

interface CertificateViewProps {
  bundle: ParticipantBundle;
  onUpdateName: (newName: string) => Promise<void>;
  onRequestCertificate: () => Promise<void>;
  onSubmitSatisfaction: (rating: number, note: string) => Promise<void>;
}

export const CertificateView: React.FC<CertificateViewProps> = ({
  bundle,
  onUpdateName,
  onRequestCertificate,
  onSubmitSatisfaction,
}) => {
  const certRef = useRef<HTMLDivElement | null>(null);
  const [nameInput, setNameInput] = useState(bundle.participant.display_name);
  const [editingName, setEditingName] = useState(false);
  const [rating, setRating] = useState<number>(bundle.satisfaction?.rating ?? 0);
  const [satNote, setSatNote] = useState<string>(bundle.satisfaction?.note || '');
  const [satSaved, setSatSaved] = useState(Boolean(bundle.satisfaction));
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [issuing, setIssuing] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [savingSat, setSavingSat] = useState(false);
  const [error, setError] = useState('');
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  const cert = bundle.certificate;
  const certificateSchool = { ...bundle.school, ...cert?.session_snapshot };
  const confirmed = bundle.participant.attendance_status === 'confirmed';
  const demoEligible = bundle.participant.attendance_status === 'pending' &&
    (Object.values(bundle.products).filter(p => p?.status === 'saved').length >= 2 || bundle.assessments.some(a => a.attempt_type === 'post'));
  const certificateWait = bundle.participant.attendance_status === 'absent'
    ? 'راجعِي المدرّبة لتصحيح حالة حضورك إن لزم.'
    : bundle.school.cert_policy === 'manual'
    ? confirmed ? 'اعتمدت المدرّبة حضورك. تظهر الشهادة هنا عند إصدارها.' : 'تنتظر الشهادة اعتماد حضورك وإصدارها من المدرّبة.'
    : confirmed ? '' : bundle.school.is_demo
    ? demoEligible ? '' : 'لرؤية نموذج الشهادة أكملي محطتين أو القياس البعدي.'
    : 'تنتظر الشهادة اعتماد حضورك من المدرّبة.';
  const verifyUrl = cert
    ? `${window.location.origin}/verify/${cert.verify_code}`
    : `${window.location.origin}/s/${bundle.school.slug}`;

  useEffect(() => {
    setNameInput(bundle.participant.display_name);
  }, [bundle.participant.display_name]);

  useEffect(() => {
    let active = true;
    setQrDataUrl('');
    if (!cert) return;
    QRCode.toDataURL(verifyUrl, {
      width: 140,
      margin: 4,
      color: { dark: '#0F1D4A', light: '#FFFFFF' },
    })
      .then(url => { if (active) setQrDataUrl(url); })
      .catch(() => {});
    return () => { active = false; };
  }, [verifyUrl]);

  const handleSaveName = async () => {
    if (nameInput.trim().length < 2 || savingName) return;
    setSavingName(true);
    setError('');
    try {
      await onUpdateName(nameInput.trim());
      setEditingName(false);
      soundEngine.playSuccess();
    } catch (e: any) {
      setError(e?.message || 'تعذر تحديث الاسم، يرجى المحاولة مجددًا.');
    } finally {
      setSavingName(false);
    }
  };

  const handleIssue = async () => {
    setIssuing(true);
    setError('');
    try {
      await onRequestCertificate();
      soundEngine.playSuccess();
    } catch (e: any) {
      setError(e?.message || 'تعذر إصدار الشهادة حاليًا.');
    } finally {
      setIssuing(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!certRef.current) return;
    setDownloadingPng(true);
    setError('');
    try {
      const dataUrl = await toPng(certRef.current, { pixelRatio: 2.5, backgroundColor: '#ffffff' });
      const link = document.createElement('a');
      link.download = `شهادة-البوصلة-${bundle.participant.display_name}.png`;
      link.href = dataUrl;
      link.click();
      soundEngine.playSuccess();
    } catch {
      setError('تعذر حفظ الصورة تلقائيًا — يمكنك استخدام زر «طباعة / حفظ PDF» كبديل فوري.');
    } finally {
      setDownloadingPng(false);
    }
  };

  const handleSaveSat = async () => {
    if (savingSat || rating < 1) return;
    setSavingSat(true);
    setError('');
    try {
      await onSubmitSatisfaction(rating, satNote);
      setSatSaved(true);
      soundEngine.playSuccess();
    } catch (e: any) {
      setError(e?.message || 'تعذر إرسال التقييم، يرجى المحاولة مجددًا.');
    } finally {
      setSavingSat(false);
    }
  };

  const [manualLink, setManualLink] = useState('');
  const copyRecoveryLink = async () => {
    const link = `${window.location.origin}/s/${bundle.school.slug}#resume=${encodeURIComponent(bundle.participant.recovery_token)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedRecovery(true);
      setTimeout(() => setCopiedRecovery(false), 2500);
    } catch {
      setManualLink(link);
    }
  };

  const pre = bundle.assessments.find((a) => a.attempt_type === 'pre');
  const post = bundle.assessments.find((a) => a.attempt_type === 'post');

  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-4xl space-y-6">
      {/* Personal Journey Summary + Satisfaction */}
      <div className="no-print grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="studio-card min-w-0 rounded-3xl p-6">
          <h3 className="text-base font-bold text-[#0F1D4A]">ملخص رحلتك في الورشة</h3>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-[#F4F8FF] p-3.5 text-center border border-[#DCE5F2]">
              <span className="block text-xs text-[#526591]">القياس القبلي</span>
              <span className="mt-1 block text-xl font-bold text-[#2553EB]">
                {pre ? `${pre.score} من ${pre.max_score}` : '—'}
              </span>
              {Boolean(pre?.is_late) && (
                <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  قياس متأخر — خارج المقارنة
                </span>
              )}
            </div>
            <div className="rounded-2xl bg-[#F0FDFA] p-3.5 text-center border border-[#0D9488]/25">
              <span className="block text-xs text-[#526591]">القياس البعدي</span>
              <span className="mt-1 block text-xl font-bold text-[#0D9488]">
                {post ? `${post.score} من ${post.max_score}` : '—'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={copyRecoveryLink}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#DCE5F2] bg-white px-4 py-2.5 text-xs font-bold text-[#4B5D8A] hover:border-[#2553EB] hover:text-[#2553EB]"
          >
            {copiedRecovery ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            <span>{copiedRecovery ? 'تم نسخ رابط الاستكمال الشخصي ✓' : 'نسخ رابطك الشخصي للعودة لاحقًا من أي جهاز'}</span>
          </button>
          {manualLink && <label className="block text-xs font-bold">رابطك الخاص، انسخيه واحفظيه في مكان آمن
            <input dir="ltr" readOnly value={manualLink} onFocus={e => e.target.select()} className="luxury-input mt-2 w-full rounded-xl p-3" />
          </label>}
        </div>

        {/* Satisfaction Card (strictly separated from learning score) */}
        <div className="studio-card min-w-0 rounded-3xl p-6">
          <h3 className="text-base font-bold text-[#0F1D4A]">انطباعك السريع عن الورشة (٣٠ ثانية)</h3>
          <div className="mt-3 flex items-center gap-2">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => {
                  soundEngine.playTick();
                  setRating(star);
                  setSatSaved(false);
                }}
                aria-label={`تقييم ${star} من 5`}
                className={`flex h-10 w-10 items-center justify-center rounded-xl border transition ${
                  star <= rating
                    ? 'border-amber-300 bg-amber-50 text-amber-500'
                    : 'border-[#DCE5F2] bg-white text-slate-300'
                }`}
              >
                <Star className={`h-5 w-5 ${star <= rating ? 'fill-amber-400' : ''}`} />
              </button>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={satNote}
              onChange={(e) => {
                setSatNote(e.target.value);
                setSatSaved(false);
              }}
              placeholder="ملاحظة مختصرة أو مقترح (اختياري)"
              className="min-w-0 flex-1 rounded-xl border border-[#DCE5F2] bg-white px-3.5 py-2 text-sm focus:border-[#2553EB] focus:outline-none"
            />
            <button
              type="button"
              disabled={savingSat || rating < 1}
              onClick={handleSaveSat}
              className="rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-60"
            >
              {savingSat ? 'جارٍ...' : satSaved ? 'تم ✓' : 'إرسال'}
            </button>
          </div>
        </div>
      </div>

      {/* Name Review & Certificate Action Bar */}
      <div className="no-print studio-card rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2553EB] to-[#0D9488] text-white shadow-md">
              <Award className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#0F1D4A]">شهادة حضور الورشة</h2>
              <p className="text-xs text-[#526591]">
                الاسم المعتمد في الشهادة: <strong className="text-[#0F1D4A]">{bundle.participant.display_name}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditingName((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE5F2] bg-white px-3.5 py-2 text-xs font-bold text-[#4B5D8A] hover:border-[#2553EB] hover:text-[#2553EB]"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>تصحيح الاسم</span>
          </button>
        </div>

        {editingName && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[#F4F8FF] p-3.5 border border-[#DCE5F2]">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="min-w-0 w-full flex-1 rounded-xl border border-[#DCE5F2] bg-white px-3.5 py-2 text-sm font-semibold"
            />
            <button
              type="button"
              disabled={savingName || nameInput.trim().length < 2}
              onClick={handleSaveName}
              className="rounded-xl bg-[#2553EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D44C8] disabled:opacity-60"
            >
              {savingName ? 'جارٍ الحفظ...' : 'حفظ الاسم وتحديث الشهادة'}
            </button>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900">
            <Clock className="h-5 w-5 shrink-0 text-amber-600" />
            <span>{error}</span>
          </div>
        )}

        {!cert ? (
          <div className="flex flex-wrap items-center justify-end gap-3">
            {certificateWait && <p role="status" className="text-sm text-[#4B5D8A]">{certificateWait}</p>}
            <button
              type="button"
              disabled={issuing || !!certificateWait || editingName}
              onClick={handleIssue}
              className="bousla-primary px-7 text-base"
            >
              <CheckCircle2 className="h-5 w-5" />
              <span>
                {issuing
                  ? 'جارٍ التجهيز...'
                  : Boolean(bundle.school.is_demo)
                  ? 'معاينة نموذج الشهادة'
                  : 'إصدار شهادة الحضور الآن'}
              </span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              disabled={downloadingPng || !qrDataUrl}
              onClick={handleDownloadPng}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#2553EB] px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-[#2553EB]/20 hover:bg-[#1D44C8] disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              <span>{downloadingPng ? 'جارٍ التجهيز...' : 'تحميل الشهادة كصورة PNG'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-[#2553EB] bg-white px-5 py-2.5 text-sm font-bold text-[#2553EB] hover:bg-[#2553EB] hover:text-white"
            >
              <Printer className="h-4 w-4" />
              <span>طباعة / حفظ PDF</span>
            </button>
          </div>
        )}
      </div>

      {/* Luxury Printable Certificate Canvas */}
      {cert && (
        <div
          ref={certRef}
          className="bousla-certificate-sheet print-sheet relative overflow-hidden rounded-3xl border-2 border-[#DCE5F2] bg-white p-8 sm:p-12 shadow-2xl"
        >
          {/* Subtle Royal Geometric Frame */}
          <div className="pointer-events-none absolute inset-3 rounded-2xl border border-[#2553EB]/20" />
          <div className="pointer-events-none absolute -top-24 -left-24 h-64 w-64 rounded-full bg-[#2553EB]/6 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-24 -right-24 h-64 w-64 rounded-full bg-[#0D9488]/8 blur-2xl" />

          {Boolean(certificateSchool.is_demo) && (
            <div className="mb-4 text-center">
              <span className="inline-block rounded-full border border-amber-300 bg-amber-100 px-3.5 py-1 text-xs font-bold text-amber-900">
                نموذج تجريبي لا يثبت حضورًا
              </span>
            </div>
          )}

          {/* Header */}
          <div className="relative flex flex-col items-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#DCE5F2] bg-gradient-to-br from-white to-[#EDF4FF] shadow-sm">
              <svg viewBox="0 0 40 40" className="h-9 w-9">
                <polygon points="20,4 24,20 20,17 16,20" fill="#2553EB" />
                <polygon points="20,36 24,20 20,23 16,20" fill="#0D9488" />
                <circle cx="20" cy="20" r="3" fill="#0F1D4A" />
              </svg>
            </div>
            <p className="mt-3 text-sm font-bold text-[#0D9488]">{certificateSchool.school_name}</p>
            <h3 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-[#0F1D4A]">شهادة حضور</h3>
            <div className="mt-3 h-1 w-24 rounded-full bg-gradient-to-l from-[#2553EB] to-[#0D9488]" />

            <p className="mt-6 text-sm sm:text-base text-[#526591]">تشهد إدارة المدرسة بحضور الأستاذة</p>
            <p className="mt-2 text-2xl sm:text-3xl font-bold text-[#2553EB]">{cert.recipient_name}</p>

            <p className="mt-4 max-w-2xl text-sm sm:text-base leading-loose text-[#0F1D4A]">
              الورشة التفاعلية بعنوان <strong>«{certificateSchool.workshop_title}»</strong>
              {certificateSchool.session_date ? `، المنعقدة بتاريخ ${certificateSchool.session_date}` : ''}، بمدة ورشة مخططة{' '}
              <strong>{certificateSchool.duration_minutes} دقيقة</strong> تدريبية وتطبيقية.
            </p>
          </div>

          {/* Footer: Presenter, Principal, QR Verification */}
          <div className="relative mt-10 grid grid-cols-1 sm:grid-cols-3 items-end gap-6 border-t border-[#DCE5F2] pt-6 text-center">
            <div>
              <p className="text-xs font-semibold text-[#526591]">{certificateSchool.presenter_role}</p>
              <p className="mt-1 text-base font-bold text-[#0F1D4A]">أ. {certificateSchool.presenter_name}</p>
            </div>

            <div className="flex flex-col items-center">
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt="رمز التحقق من الشهادة"
                  className="h-20 w-20 rounded-xl border border-[#DCE5F2] p-1 bg-white"
                />
              )}
              <span className="mt-1.5 text-[11px] font-mono font-bold text-[#526591]">{cert.verify_code}</span>
              <span className="text-[10px] text-[#8CA0C6]">امسحي للتحقق من صحة الشهادة</span>
              <a
                href={verifyUrl}
                target="_blank"
                rel="noreferrer"
                className="no-print mt-1.5 inline-flex items-center gap-1 rounded-lg border border-[#2553EB]/30 bg-[#EBF3FF] px-2.5 py-1 text-[11px] font-bold text-[#2553EB] hover:bg-[#2553EB] hover:text-white transition"
              >
                افتحي رابط التحقق مباشرة
              </a>
            </div>

            <div>
              <p className="text-xs font-semibold text-[#526591]">مديرة المدرسة</p>
              <p className="mt-1 text-base font-bold text-[#0F1D4A]">
                {certificateSchool.principal_name ? `أ. ${certificateSchool.principal_name}` : '—'}
              </p>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
};
