import { HomeLink } from '../components/HomeLink';
import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { Compass, Download, Printer, Users } from 'lucide-react';
import { api } from '../lib/api';
import { ACTIVITY_STAGES } from '../../shared/workshopProgress';
import { STAGE_META, WARMUP_CHALLENGES } from '../../shared/workshopContent';
import type { WorkshopStage } from '../../shared/types';

const prompts: Record<WorkshopStage, string> = {
  warmup: 'ما التحدي الذي تودين معالجته في حصتك القادمة؟ اختاريه على هاتفك.',
  pre: 'أجيبي عن الأسئلة الأربعة على هاتفك قبل البدء بالمحطات.',
  goal: 'اختاري درسًا قريبًا. ماذا ستفعل الطالبة في نهايته؟ وما المهمة التي تكشف تحقق الهدف؟',
  priority: 'بقيت ١٥ دقيقة من الحصة. ما الذي ستبقينه، وما الذي ستختصرينه أو تؤجلينه؟ علّلي اختيارك.',
  time: 'وزّعي دقائق حصتك، ثم عدّلي التوزيع بعد تأخّر الأدوات دقيقتين. كيف حافظتِ على التقويم الختامي؟',
  classroom: 'تخيّلي الانتقال إلى العمل الجماعي. ما أول عبارة ستقولينها؟ وما الخطوات الثلاث التي ستتبعها الطالبات؟',
  post: 'أجيبي عن الأسئلة الأربعة على هاتفك، ثم راجعي تفسير إجاباتك.',
  week_plan: 'حددي ممارسة واحدة ستجربينها خلال الأسبوع، وموعد تنفيذها، والدليل الذي ستجمعينه.',
  certificate: 'أكملي الخطوات الثماني على هاتفك واحفظي خطة الأسبوع. ستجدين حالة شهادتك في ختام الورشة.',
};

export const ProjectorView: React.FC = () => {
  const { slug = 'demo' } = useParams();
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getProjectorData>> | null>(null);
  const [loadError, setLoadError] = useState('');
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    let active = true;
    let timer: number;
    setData(null);
    setLoadError('');
    const refresh = async () => {
      try {
        const result = await api.getProjectorData(slug);
        if (!active) return;
        setData(result);
        setLoadError('');
      } catch (err) {
        if (!active) return;
        if (err && typeof err === 'object' && 'status' in err && [403, 404].includes(Number(err.status))) {
          setData(null);
        }
        setLoadError(err instanceof Error ? err.message : 'تعذر الاتصال بشاشة العرض.');
      } finally {
        if (active) timer = window.setTimeout(refresh, 5000);
      }
    };
    void refresh();
    return () => { active = false; window.clearTimeout(timer); };
  }, [slug]);

  const schoolSlug = data?.school.slug;
  useEffect(() => {
    let active = true;
    setQrUrl('');
    if (schoolSlug) {
      QRCode.toDataURL(`${window.location.origin}/s/${encodeURIComponent(schoolSlug)}`, {
        width: 480, margin: 4, color: { dark: '#0F1D4A', light: '#FFFFFF' },
      }).then((url) => { if (active) setQrUrl(url); }).catch(() => {});
    }
    return () => { active = false; };
  }, [schoolSlug]);

  if (!data) {
    return (
      <main className="min-h-screen grid place-items-center px-4">
        <div className="studio-card max-w-lg space-y-4 rounded-3xl p-8 text-center">
          <h1 className="text-2xl font-bold text-[#0F1D4A]">شاشة العرض الجماعي</h1>
          <p role="status" className="text-[#526591]">{loadError || 'جارٍ تحميل الجلسة…'}</p>
          {loadError && <Link className="inline-block rounded-xl bg-[#2553EB] px-5 py-3 text-sm font-bold text-white" to="/">الصفحة الرئيسية</Link>}
        </div>
      </main>
    );
  }

  const { school, stats } = data;
  const stage = school.active_stage;
  const meta = STAGE_META[stage];
  const votes = Object.values(stats.challengeCounts).reduce((sum, count) => sum + count, 0);
  const responses = stage === 'warmup' ? votes : stage === 'pre' ? stats.preCompleted :
    stage === 'post' ? stats.postCompleted : stage === 'certificate' ? null : stats.stationCounts[stage] || 0;

  return (
    <div dir="rtl" className="mx-auto max-w-[1600px] space-y-6 px-4 py-5 sm:px-8 lg:px-14 lg:py-9 text-[#0F1D4A]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE5F2] pb-5">
        <div className="flex min-w-0 items-center gap-3">
          <HomeLink school={school.slug} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2553EB] to-[#0D9488] text-white">
            <Compass className="h-6 w-6" aria-hidden="true" />
          </HomeLink>
          <div className="min-w-0 break-words">
            <p className="text-sm font-bold text-[#08746C]">{school.school_name}{Boolean(school.is_demo) && ' • جلسة تجريبية'}</p>
            <h1 className="mt-1 text-2xl font-bold sm:text-4xl">{school.workshop_title}</h1>
          </div>
        </div>
        <p className="inline-flex items-center gap-2 rounded-xl bg-[#EBF3FF] px-4 py-2 font-bold text-[#2145BE]"><Users aria-hidden="true" className="h-5 w-5" /> المنضمات {stats.totalJoined}</p>
      </header>
      {loadError && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-900">انقطع التحديث. نعرض آخر بيانات متاحة ونحاول الاتصال مجددًا.</p>}
      <main className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.4fr)]">
        <section className="studio-card min-w-0 rounded-3xl p-5 sm:p-8 lg:p-10" aria-labelledby="projector-stage">
          <p className="text-sm font-bold text-[#08746C]">{stage === 'certificate' ? 'ختام الورشة' : `الخطوة ${ACTIVITY_STAGES.indexOf(stage) + 1} من ${ACTIVITY_STAGES.length}`} • {school.mode === 'live' ? 'جلسة موجهة' : 'تفاعل مفتوح'}</p>
          <h2 id="projector-stage" className="mt-3 text-3xl font-bold sm:text-5xl">{meta.title}</h2>
          <p className="my-6 max-w-[34em] text-xl leading-relaxed text-[#253B68] sm:text-3xl sm:leading-relaxed">{prompts[stage]}</p>
          {stage === 'warmup' && votes > 0 && (
            <div className="space-y-4 border-t border-[#DCE5F2] pt-5">
              <h3 className="font-bold text-[#4B5D8A]">اختيارات المجموعة · عدد الاستجابات {votes}</h3>
              {WARMUP_CHALLENGES.map((challenge) => {
                const count = stats.challengeCounts[challenge.id] || 0;
                const pct = Math.round(count * 100 / votes);
                return (
                  <div key={challenge.id}>
                    <div className="flex items-center justify-between gap-3 font-bold">
                      <span>{challenge.title}</span><span className="shrink-0 text-[#2145BE]">{count} ({pct}٪)</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#E6EFFC]" aria-hidden="true">
                      <div className="h-full rounded-full bg-[#0D9488]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {responses !== null && (
            <p className="mt-6 border-t border-[#DCE5F2] pt-4 text-sm font-semibold text-[#526591]">
              {stage === 'warmup' ? 'اخترن تحديًا' : ['pre', 'post'].includes(stage) ? 'أرسلن القياس' : 'حفظن المخرج'}: {responses} من {stats.totalJoined}
            </p>
          )}
        </section>

        <aside className="studio-card min-w-0 rounded-3xl p-5 text-center sm:p-6">
          <h2 className="text-xl font-bold">الانضمام إلى الورشة</h2>
          {qrUrl && <img width="230" height="230" src={qrUrl} alt="رمز الاستجابة السريعة للانضمام إلى هذه الجلسة" className="mx-auto mt-3 w-full max-w-60"/>}
          <p className="mt-3 text-sm text-[#4B5D8A]">امسحي الرمز أو أدخلي رمز الجلسة في الصفحة الرئيسية.</p>
          <p dir="ltr" className="mt-1 break-all font-mono text-3xl font-bold tracking-widest text-[#2145BE]">{school.join_code}</p>
          <div className="no-print mt-5 flex flex-wrap items-center justify-center gap-2">
            <Link to={`/s/${school.slug}`} className="inline-flex items-center rounded-xl bg-[#2553EB] px-4 py-3 text-sm font-bold text-white">فتح الورشة</Link>
            {qrUrl && <a href={qrUrl} download={`qr-${school.slug}.png`} className="inline-flex items-center gap-1 rounded-xl border border-[#DCE5F2] px-3 py-3 text-xs font-bold"><Download className="h-4 w-4" />حفظ الرمز</a>}
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-xl border border-[#DCE5F2] px-3 py-3 text-xs font-bold"><Printer className="h-4 w-4" />طباعة العرض</button>
          </div>
        </aside>
      </main>
    </div>
  );
};
