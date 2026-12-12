import { HomeLink } from '../components/HomeLink';
import { durationLabel } from '../../shared/durationLabel';
import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, XCircle, ShieldCheck, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
import { PublicPlatformFooter } from '../components/PublicPlatformFooter';

export const VerifyCertificatePage: React.FC = () => {
  const { code = '' } = useParams();
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.verifyCertificate>> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    setLoading(true);
    setResult(null);
    setError('');
    api
      .verifyCertificate(code)
      .then((res) => { if (current) setResult(res); })
      .catch((e: Error) => { if (current) setError(e?.message || 'تعذر التحقق من الرمز.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [code]);

  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex-1 px-4 py-12 flex flex-col items-center justify-center">
        <div className="studio-card w-full max-w-xl rounded-3xl p-4 sm:p-8 text-center">
        <HomeLink aria-label="شعار التحقق، العودة إلى الصفحة الرئيسية" className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EBF3FF] text-[#2553EB]">
          <ShieldCheck className="h-7 w-7" />
        </HomeLink>
        <h1 className="mt-4 text-2xl font-bold text-[#0F1D4A]">
          {result?.type === 'execution_proof' ? 'التحقق من إثبات تنفيذ ورشة تدريبية' : 'التحقق من شهادة حضور'}
        </h1>
        <p dir="ltr" className="mt-2 select-all break-all text-base font-mono font-bold text-[#006c69]">{code?.toUpperCase()}</p>

        {loading && <p className="mt-8 text-sm text-[#526591]">جارٍ التحقق من السجل...</p>}

        {!loading && error && (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900">
            <XCircle className="mx-auto h-8 w-8 text-rose-600" />
            <p className="mt-2 font-bold">{error}</p>
          </div>
        )}

        {!loading && result && (
          <div className="mt-6 space-y-4 text-right">
            <div
              className={`flex items-center gap-3 rounded-2xl border p-4 ${
                Boolean(result.certificate.is_demo)
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : result.valid
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              {result.valid && !result.certificate.is_demo ? (
                <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="h-6 w-6 shrink-0 text-amber-600" />
              )}
              <div>
                <p className="font-bold">
                  {Boolean(result.certificate.is_demo)
                    ? 'نموذج تجريبي لا يثبت حضورًا رسميًا'
                    : result.valid
                    ? result.type === 'execution_proof'
                      ? 'إثبات تنفيذ مسجّل'
                      : 'شهادة حضور مسجّلة'
                    : 'تم إلغاء هذا الإصدار أو استبداله بإصدار أحدث'}
                </p>
                {!result.valid && result.certificate.revoke_reason && (
                  <p className="text-xs mt-0.5">السبب: {result.certificate.revoke_reason}</p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-[#DCE5F2] bg-white p-5 space-y-2.5 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-[#526591]">
                  {result.type === 'execution_proof' ? 'مدرّبة الورشة:' : 'اسم المشاركة:'}
                </span>
                <strong className="text-[#0F1D4A]">{result.certificate.recipient_name}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#526591]">الورشة:</span>
                <strong className="text-[#0F1D4A]">{result.certificate.workshop_title}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#526591]">المدرسة:</span>
                <strong className="text-[#0F1D4A]">{result.certificate.school_name}</strong>
              </div>
              {result.type !== 'execution_proof' && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#526591]">{result.certificate.presenter_role}:</span>
                  <strong className="text-[#0F1D4A]">{result.certificate.presenter_name}</strong>
                </div>
              )}
              {result.certificate.principal_name && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#526591]">مديرة المدرسة:</span>
                  <strong className="text-[#0F1D4A]">{result.certificate.principal_name}</strong>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-[#526591]">{result.type === 'execution_proof' ? 'المدة الفعلية' : 'مدة الورشة'}</span>
                <strong className="text-[#0F1D4A]">{durationLabel(result.certificate.duration_minutes)}</strong>
              </div>
              {result.type === 'execution_proof' && typeof result.certificate.approved_attendance_count === 'number' && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#526591]">عدد الحاضرات المعتمد حضورهن:</span>
                  <strong className="text-[#0D9488]">{result.certificate.approved_attendance_count} معلمة</strong>
                </div>
              )}
              {!result.certificate.session_date && !result.certificate.is_demo && result.type === 'attendance' && (
                <p className="text-sm text-[#526591]">تاريخ اللقاء غير مسجّل في الإصدار الأصلي.</p>
              )}
              {result.certificate.session_date && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#526591]">تاريخ الانعقاد:</span>
                  <strong className="text-[#0F1D4A]">{result.certificate.session_date}</strong>
                </div>
              )}
            </div>
            <p className="text-center text-xs text-[#526591]">
              حفاظًا على الخصوصية، تعرض هذه الصفحة بيانات التحقق من الشهادة فقط دون أي درجات أو إجابات.
            </p>
          </div>
        )}

        <div className="mt-8">
          <HomeLink aria-label="العودة إلى منصة البوصلة التربوية"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#2553EB] hover:underline"
          >
            <ArrowRight className="h-4 w-4" />
            <span>العودة إلى منصة البوصلة التربوية</span>
          </HomeLink>
        </div>
      </div>
      </div>
      <PublicPlatformFooter />
    </div>
  );
};
