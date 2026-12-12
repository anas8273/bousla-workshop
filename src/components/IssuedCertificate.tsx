import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Printer, QrCode } from 'lucide-react';
import type { CertificateRecord, SchoolConfig } from '../../shared/types';
import { certificateData, type CertificateData } from '../../shared/certificates';

type Files = { key: string; png?: string; pdf?: string; failed?: boolean };

function FilesPanel({ data, filesOnly }: { data: CertificateData; filesOnly?: boolean }) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<Files>();
  const [copy, setCopy] = useState<'done' | 'manual'>();
  const code = useRef<HTMLElement>(null);
  // New objects arrive every six seconds. Only a real change should replace a ready download.
  const key = JSON.stringify(data);
  const files = result?.key === key ? result : undefined;

  useEffect(() => {
    let cancelled = false;
    let png: string | undefined;
    let pdf: string | undefined;
    const snapshot: CertificateData = JSON.parse(key);
    async function prepare() {
      try {
        const { prepareImage, preparePdf } = await import('../lib/certificateFiles');
        if (cancelled) return;
        const image = await prepareImage(snapshot);
        if (cancelled) return;
        png = URL.createObjectURL(image.png);
        setResult({ key, png });
        if (!image.jpeg) throw new Error('JPEG unavailable');
        const document = await preparePdf(image.jpeg, snapshot);
        if (cancelled) return;
        pdf = URL.createObjectURL(document);
        setResult({ key, png, pdf });
      } catch {
        if (!cancelled) setResult({ key, png, failed: true });
      }
    }
    void prepare();
    return () => {
      cancelled = true;
      if (png) URL.revokeObjectURL(png);
      if (pdf) URL.revokeObjectURL(pdf);
    };
  }, [key, attempt]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(data.code);
      setCopy('done');
    } catch {
      if (code.current) {
        const range = document.createRange();
        range.selectNodeContents(code.current);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setCopy('manual');
    }
  };
  const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-bold max-[380px]:w-full';
  return (
    <section className="studio-card rounded-3xl p-4 sm:p-6" aria-label="ملفات الشهادة">
      <div className="no-print mb-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#10294b]">
              {filesOnly ? 'نسخة من شهادتك السابقة' : data.demo ? 'نموذج الشهادة التجريبي' : 'شهادة حضورك جاهزة'}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-[#425879]">
              رقم الشهادة
              <bdi
                dir="ltr"
                ref={code}
                className="select-all break-all font-mono text-base font-bold text-[#006c69]"
              >
                {data.code}
              </bdi>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 max-[380px]:w-full max-[380px]:flex-nowrap">
            <button type="button" className={button + ' bg-teal-50 text-teal-800'} onClick={copyCode}>
              {copy === 'done' ? <Check size={17} /> : <Copy size={17} />}
              {copy === 'done' ? 'تم نسخ الرقم' : 'نسخ الرقم'}
            </button>
            <a
              className={button + ' bg-slate-100 text-slate-800'}
              href={data.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <QrCode size={18} /> فتح التحقق
            </a>
          </div>
        </div>
        {!data.demo && !data.sessionDate && (
          <p className="text-sm text-slate-600">تاريخ اللقاء غير مسجّل في الإصدار الأصلي.</p>
        )}
        {copy === 'manual' && <p role="status">اضغطي مطولًا على الرقم المحدد ثم اختاري «نسخ».</p>}
        <div className="flex flex-wrap gap-2" aria-live="polite">
          {files?.pdf && (
            <a
              className={button + ' bg-[#1851cf] text-white hover:bg-blue-800'}
              href={files.pdf}
              download={data.code + '.pdf'}
            >
              <Download size={18} />
              تنزيل PDF
            </a>
          )}
          {files?.png && (
            <>
              <a
                className={button + ' bg-[#006c69] text-white hover:bg-teal-900'}
                href={files.png}
                download={data.code + '.png'}
              >
                <Download size={18} />
                تنزيل صورة PNG
              </a>
              <a
                className={button + ' bg-slate-100 text-slate-800'}
                href={files.png}
                target="_blank"
                rel="noopener"
              >
                <ExternalLink size={17} />
                فتح الصورة
              </a>
              {!filesOnly && <button className={button + ' text-slate-700'} type="button" onClick={() => window.print()}>
                <Printer size={17} />
                طباعة
              </button>}
            </>
          )}
          {files?.failed ? (
            <div className="w-full rounded-xl bg-amber-50 p-3 text-sm text-amber-950" role="alert">
              {files.png
                ? 'تعذّر تجهيز PDF. يمكنكِ حفظ الصورة أو طباعتها.'
                : 'تعذّر تجهيز الملفات. رقم الشهادة ورابط التحقق متاحان.'}
              <button
                type="button"
                className="mx-2 min-h-11 font-bold underline"
                onClick={() => {
                  setResult(undefined);
                  retry((n) => n + 1);
                }}
              >
                إعادة المحاولة
              </button>
            </div>
          ) : (
            !files?.pdf && (
              <span className="self-center text-sm text-slate-600">
                {files?.png ? 'جارٍ إعداد PDF…' : 'جارٍ إعداد الملفات…'}
              </span>
            )
          )}
        </div>
        {files?.png && (
          <p className="text-sm text-slate-600">
            إذا لم يبدأ التنزيل على جوالك، افتحي الصورة واضغطي عليها مطولًا لحفظها.
          </p>
        )}
      </div>
      {!filesOnly && files?.png && (
        <img
          className="bousla-certificate-sheet mx-auto w-full rounded-lg"
          src={files.png}
          width="2240"
          height="1584"
          alt={`شهادة ${data.name} في ${data.title}، ${data.school}، ${data.sessionDate}`}
        />
      )}
    </section>
  );
}

export function IssuedCertificate({
  school,
  certificate,
  filesOnly = false,
}: {
  filesOnly?: boolean;
  school: SchoolConfig;
  certificate: CertificateRecord;
}) {
  const data = certificateData(school, certificate, window.location.origin);
  return data ? <FilesPanel key={data.code} data={data} filesOnly={filesOnly} /> : <p role="alert">هذه الشهادة غير متاحة.</p>;
}
