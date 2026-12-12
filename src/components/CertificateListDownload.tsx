import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '../lib/api';

type Props = {
  slug: string;
  pin: string;
  delimiter: 'comma' | 'semicolon';
};

// Authenticate again on click, including after the presenter left the tab open.
// Never fall back to the full session report, which contains private results.
export function CertificateListDownload({ slug, pin, delimiter }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const revision = useRef(0);
  useEffect(() => {
    setPending(false);
    setError('');
    return () => { revision.current++; };
  }, [slug, pin, delimiter]);

  async function download() {
    if (pending) return;
    const current = ++revision.current;
    setPending(true);
    setError('');
    try {
      const file = await api.exportPresenterCsv(slug, pin, delimiter, 'certificates');
      if (current !== revision.current) return;
      const href = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = href;
      link.download = `شهادات-${slug}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 30000);
    } catch (e) {
      if (current === revision.current) setError(e instanceof Error ? e.message : 'تعذّر إعداد كشف الشهادات.');
    } finally {
      if (current === revision.current) setPending(false);
    }
  }

  return (
    <div className="max-w-full">
      <button type="button" disabled={pending} onClick={download}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#006c69] px-4 py-2 text-sm font-bold text-white hover:bg-teal-900 disabled:opacity-60">
        <Download size={17} /> {pending ? 'جارٍ تحديث الكشف…' : 'تنزيل كشف أرقام الشهادات CSV'}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-rose-800">{error}</p>}
    </div>
  );
}
