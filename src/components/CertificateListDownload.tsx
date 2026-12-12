import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { certificateList } from '../../shared/certificates';
import type { CertificateRecord, SchoolConfig } from '../../shared/types';

type Props = {
  school: SchoolConfig;
  roster: { id: string; certificate: CertificateRecord | null }[];
  delimiter: 'comma' | 'semicolon';
};

// Uses only the presenter's authenticated roster, with no extra network or new public export route.
export function CertificateListDownload({ school, roster, delimiter }: Props) {
  const csv = certificateList(school, roster, window.location.origin, delimiter === 'comma' ? ',' : ';');
  const [file, setFile] = useState<{ csv: string; href: string }>();
  useEffect(() => {
    if (!csv) {
      setFile(undefined);
      return;
    }
    const href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    setFile({ csv, href });
    return () => URL.revokeObjectURL(href);
  }, [csv]);
  if (!csv) return <p className="text-sm text-slate-600">يتاح كشف الأرقام عند إصدار أول شهادة سارية.</p>;
  if (file?.csv !== csv) return <p role="status">جارٍ تجهيز الكشف…</p>;
  return (
    <a
      href={file.href}
      download={`شهادات-${school.slug}.csv`}
      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#006c69] px-4 py-2 text-sm font-bold text-white"
    >
      <Download size={17} /> تنزيل كشف أرقام الشهادات CSV
    </a>
  );
}
