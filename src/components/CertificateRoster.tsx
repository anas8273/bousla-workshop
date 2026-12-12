import { useState } from 'react';
import { Calendar, Search, Settings } from 'lucide-react';
import { certificateDateError, certificateGroup, sessionDiffers, type CertificateRow } from '../../shared/certificates';
import { durationLabel } from '../../shared/durationLabel';
import { STAGE_META } from '../../shared/workshopContent';
import type { SchoolConfig } from '../../shared/types';

const filters = [
  ['all', 'الكل'], ['active', 'شهادات سارية'], ['pending', 'مكتملات بانتظار اعتماد الحضور'],
  ['confirmed', 'مكتملات معتمدات بلا شهادة'], ['incomplete', 'خطوات ناقصة'],
  ['absent', 'لم يثبت الحضور'], ['withdrawn', 'شهادات ملغاة'],
] as const;

export function SessionNotice({ school, roster, now, edit }: {
  school: SchoolConfig; roster: CertificateRow[]; now: number; edit: () => void;
}) {
  if (school.is_demo) return null;
  const dateMessage = certificateDateError(school, now);
  const differs = sessionDiffers(school, roster);
  const short = school.duration_minutes <= STAGE_META.certificate.minutes;
  const review = Boolean(dateMessage || differs || short);
  return (
    <section aria-label="بيانات اللقاء" className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4 text-sm ${review ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-teal-200 bg-teal-50 text-teal-950'}`}>
      <div className="min-w-0 space-y-1">
        <h3 className="flex flex-wrap items-center gap-2 font-bold"><Calendar size={18} />
          بيانات اللقاء <bdi>{school.session_date || 'التاريخ غير مسجّل'}</bdi> · {durationLabel(school.duration_minutes)}
        </h3>
        {dateMessage && <p>{dateMessage}</p>}
        {short && <p>راجعي مدة الورشة كاملة. خُصّصت دقيقتان للختام وحده في دليل الورشة.</p>}
        {differs && <p>تختلف بيانات بعض الشهادات السابقة. يظلّ تاريخ كل شهادة ومدتها محفوظين عند التنزيل.</p>}
      </div>
      <button type="button" onClick={edit} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-current bg-white px-3 py-2 font-bold">
        <Settings size={16}/> مراجعة التاريخ والمدة
      </button>
    </section>
  );
}

export function CertificateRoster({ roster, children }: {
  roster: CertificateRow[]; children: (row: CertificateRow) => React.ReactNode;
}) {
  const [filter, setFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const included = roster.filter(row => (filter === 'all' || certificateGroup(row) === filter) &&
    (!query || row.display_name.toLowerCase().includes(query) || row.certificate?.verify_code.toLowerCase().includes(query)));
  if (!roster.length) return <p className="text-sm text-slate-600">لا توجد مشاركات بعد.</p>;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex min-w-0 items-center gap-2 rounded-xl border border-[#cbd9ee] bg-white px-3 focus-within:border-blue-600">
          <Search aria-hidden="true" size={18} className="shrink-0 text-slate-500" />
          <input aria-label="البحث بالاسم أو رقم الشهادة" type="search" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="ابحثي بالاسم أو رقم الشهادة" className="min-h-11 w-full min-w-0 bg-transparent text-sm outline-none"/>
        </label>
        <select aria-label="تصفية حسب حالة الشهادة" value={filter} onChange={e => setFilter(e.target.value)}
          className="min-h-11 w-full min-w-0 rounded-xl border border-[#cbd9ee] bg-white px-3 text-sm font-bold text-[#123b69]">
          {filters.map(([key, label]) => {
            const count = key === 'all' ? roster.length : roster.filter(p => certificateGroup(p) === key).length;
            return <option key={key} value={key}>{label} ({count})</option>;
          })}
        </select>
      </div>
      {(!included.length || filter !== 'all' || query) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
          <span role="status">{included.length ? `تظهر ${included.length} من ${roster.length} · يشمل الكشف كل الشهادات السارية للمدرسة.` : 'لا توجد نتائج مطابقة.'}</span>
          <button type="button" onClick={() => { setSearch(''); setFilter('all'); }} className="min-h-10 font-bold text-blue-700">عرض الكل</button>
        </div>
      )}
      {included.map(children)}
    </>
  );
}
