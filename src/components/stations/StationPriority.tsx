import { useDraftState } from '../../lib/workshopDraft';
import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Layers,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Zap,
  Scissors,
  CalendarClock,
  Sparkles,
  AlertTriangle,
} from 'lucide-react';
import { PRIORITY_TASKS } from '../../../shared/workshopContent';
import type { PriorityStationData } from '../../../shared/types';
import { getPriorityError, priorityMinutes } from '../../../shared/stationRules';
import { soundEngine } from '../../lib/sound';
import { burstCelebration } from '../../lib/confetti';

interface StationPriorityProps {
  initialData?: Partial<PriorityStationData>;
  onSave: (data: PriorityStationData) => Promise<void>;
}

type BucketKey = 'now' | 'shorten' | 'defer';

const QUICK_JUSTIFICATIONS = [
  'أحمي وقت التدريب الموجه وبطاقة التحقق لأنها جوهر الهدف، وأختصر العرض وأؤجّل التزيين.',
  'أركّز الدقائق الأخيرة على تثبيت الفهم الفردي لكل طالبة بدل المهام الشكلية.',
  'أوازن بين دعم الطالبات المتعثرات وبطاقة الخروج لضمان تحقق الهدف ضمن الـ١٥ دقيقة.',
];

const BUCKET_META: Record<
  BucketKey,
  {
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    activeCls: string;
    idleCls: string;
    ringCls: string;
  }
> = {
  now: {
    title: 'أنفّذ الآن',
    subtitle: 'أولوية قصوى',
    icon: Zap,
    activeCls: 'bg-gradient-to-l from-[#2553EB] to-[#1D4ED8] text-white border-[#2553EB] shadow-md shadow-[#2553EB]/25',
    idleCls: 'border-[#DCE5F2] bg-white text-[#334155] hover:border-[#2553EB]/50 hover:bg-[#F4F8FF]',
    ringCls: 'border-[#2553EB]/35 bg-[#F8FBFF]',
  },
  shorten: {
    title: 'أختصر',
    subtitle: 'نموذج سريع',
    icon: Scissors,
    activeCls: 'bg-gradient-to-l from-[#0D9488] to-[#0F766E] text-white border-[#0D9488] shadow-md shadow-[#0D9488]/25',
    idleCls: 'border-[#DCE5F2] bg-white text-[#334155] hover:border-[#0D9488]/50 hover:bg-[#F0FDFA]',
    ringCls: 'border-[#0D9488]/35 bg-[#F4FDFB]',
  },
  defer: {
    title: 'أؤجّل',
    subtitle: 'لوقت لاحق',
    icon: CalendarClock,
    activeCls: 'bg-slate-700 text-white border-slate-700 shadow-md',
    idleCls: 'border-[#DCE5F2] bg-white text-[#334155] hover:border-slate-400 hover:bg-slate-50',
    ringCls: 'border-slate-300 bg-slate-50/70',
  },
};

function getChoiceFeedback(taskId: string, chosen: BucketKey, ideal: BucketKey): { ok: boolean; text: string } {
  if (chosen === ideal) {
    if (ideal === 'now') return { ok: true, text: 'قرار دقيق ✓ هذه المهمة تحمي جوهر التعلم مباشرة.' };
    if (ideal === 'shorten') return { ok: true, text: 'قرار ذكي ✓ اختصارها يحافظ على زمن الحصة دون إلغاء المشاركة.' };
    return { ok: true, text: 'قرار متوازن ✓ تأجيلها يوفر دقائق ثمينة للهدف الأساسي.' };
  }
  if (ideal === 'now') {
    return { ok: false, text: 'تنبيه: تأجيل أو اختصار هذه المهمة قد يضعف تحقق الهدف الأساسي للطالبات.' };
  }
  if (taskId === 'card-decor' && chosen === 'now') {
    return { ok: false, text: 'تنبيه: التزيين يستهلك ٦ دقائق من أصل ١٥ دون أثر مباشر على إتقان المهارة.' };
  }
  return { ok: false, text: 'يمكن تحسين التوازن: جرّبي خيارًا يحمي وقت التدريب والتحقق الفردي أكثر.' };
}

export const StationPriority: React.FC<StationPriorityProps> = ({ initialData, onSave }) => {
  const [buckets, setBuckets] = useDraftState<Record<string, BucketKey>>('buckets', initialData?.buckets || {});
  const [justification, setJustification] = useDraftState('justification', initialData?.justification || '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const assignBucket = (taskId: string, bucket: BucketKey) => {
    soundEngine.playTick();
    setSaveError('');
    setBuckets((prev) => ({ ...prev, [taskId]: bucket }));
  };

  const sortedCount = PRIORITY_TASKS.filter((t) => Boolean(buckets[t.id])).length;
  const allSorted = sortedCount === PRIORITY_TASKS.length;
  const idealMatches = PRIORITY_TASKS.filter((t) => buckets[t.id] === t.idealBucket).length;
  const protectionPct = Math.round((idealMatches / PRIORITY_TASKS.length) * 100);

  // Live 15-minute budget calculation (now = full duration, shorten = 2 min quick model, defer = 0 min)
  const allocatedMinutes = priorityMinutes(buckets);
  const isOverTime = allocatedMinutes > 15;
  const hasJustification = justification.trim().length >= 5;

  const handleSave = async () => {
    const issue = getPriorityError(buckets, justification);
    if (issue) {
      soundEngine.playAlert();
      setSaveError(issue);
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const keptTask = PRIORITY_TASKS.filter((t) => buckets[t.id] === 'now')
        .map((t) => t.title)
        .join(' + ');
      const deferredTask = PRIORITY_TASKS.filter((t) => buckets[t.id] !== 'now')
        .map((t) => `${t.title} (${buckets[t.id] === 'shorten' ? 'اختصار' : 'تأجيل'})`)
        .join('، ');

      await onSave({
        buckets,
        keptTask,
        deferredTask,
        justification: justification.trim(),
      });
      soundEngine.playSuccess();
      burstCelebration();
    } catch (e: any) {
      setSaveError(e?.message || 'تعذر حفظ الأولويات، يرجى المحاولة مجددًا.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-4xl space-y-5">
      {/* Unified Sunlit Editorial Header */}
      <div className="studio-card relative overflow-hidden rounded-3xl">
        <div className="relative flex w-full items-end min-h-44 sm:min-h-52">
          <img
            src="/media/scene-priority.jpg"
            alt="مشهد المحطة الثانية: اختاري الأولويات"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(15, 29, 74, 0.46) 0%, rgba(15, 29, 74, 0.88) 100%)',
            }}
          />
          <div className="relative w-full p-5 sm:p-6 text-white">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-[#10234F]/70 px-3 py-1 text-xs font-bold backdrop-blur-md">
              <Layers className="h-3.5 w-3.5 text-amber-300" />
              <span>المحطة ٢ من ٤ • تحدي الـ ١٥ دقيقة الأخيرة</span>
            </span>
            <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold">اختاري الأولويات تحت ضغط الوقت</h2>
          </div>
        </div>

        <div className="flex items-start gap-3 bg-white/95 p-4 sm:p-5 text-xs sm:text-sm text-[#334155] border-t border-[#DCE5F2]">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#2553EB]" />
          <p className="leading-relaxed">
            <strong className="text-[#0F1D4A]">الموقف الصفي:</strong> تبقّت ١٥ دقيقة فقط من الحصة، ولديك ٤ مهام متنافسة.
            صنّفي كل مهمة أدناه إلى (<strong className="text-[#2553EB]">أنفّذ الآن</strong> /{' '}
            <strong className="text-[#0D9488]">أختصر</strong> / <strong className="text-slate-700">أؤجّل</strong>)
            لحماية تعلم الطالبات ضمن الوقت المتاح. في هذا التمرين تستغرق المهمة المختصرة دقيقتين.
          </p>
        </div>
      </div>

      {/* Live Compact Telemetry Strip (Protection % + Live 15-Minute Budget + Sorted Count) */}
      <div className="min-[1024px]:sticky min-[1024px]:top-[108px] z-30 studio-card rounded-2xl px-4 py-3 border border-[#2553EB]/20 bg-white/95 backdrop-blur-xl shadow-md">
        <div className="grid grid-cols-3 gap-2 sm:gap-4 items-center text-center">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5">
            <ShieldCheck className={`h-5 w-5 shrink-0 ${protectionPct >= 75 ? 'text-[#0D9488]' : 'text-amber-500'}`} />
            <div className="leading-tight text-center sm:text-right">
              <span className="block text-[10px] font-bold text-[#526591]">التوافق مع المثال</span>
              <span className="text-sm sm:text-base font-extrabold text-[#0F1D4A]">{protectionPct}٪</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5 border-x border-[#DCE5F2] px-2">
            {isOverTime ? (
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-500" />
            ) : (
              <Clock className="h-5 w-5 shrink-0 text-[#2553EB]" />
            )}
            <div className="leading-tight text-center sm:text-right">
              <span className="block text-[10px] font-bold text-[#526591]">ميزانية الـ١٥ د</span>
              <span className={`text-sm sm:text-base font-extrabold ${isOverTime ? 'text-rose-600' : 'text-[#2553EB]'}`}>
                {allocatedMinutes} / ١٥ د
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5">
            <CheckCircle2 className={`h-5 w-5 shrink-0 ${allSorted ? 'text-emerald-600' : 'text-[#8CA0C6]'}`} />
            <div className="leading-tight text-center sm:text-right">
              <span className="block text-[10px] font-bold text-[#526591]">المهام المفروزة</span>
              <span className="text-sm sm:text-base font-extrabold text-[#0F1D4A]">
                {sortedCount} من {PRIORITY_TASKS.length}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Unified Sculpted Task Cards (Zero Duplicate Boxes!) */}
      <div className="grid gap-3.5 sm:grid-cols-2">
        {PRIORITY_TASKS.map((task, idx) => {
          const chosen = buckets[task.id];
          const feedback = chosen ? getChoiceFeedback(task.id, chosen, task.idealBucket) : null;
          return (
            <div
              key={task.id}
              className={`studio-card rounded-2xl p-4 sm:p-5 space-y-3.5 transition-all duration-200 border-2 ${
                chosen ? BUCKET_META[chosen].ringCls : 'border-white/90'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EBF3FF] text-xs font-extrabold text-[#2553EB]">
                    0{idx + 1}
                  </span>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-[#0F1D4A] leading-snug">{task.title}</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[#EBF3FF] px-2.5 py-0.5 text-[11px] font-bold text-[#2553EB]">
                        {task.tag}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-[#526591]">
                        {task.minutes}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Full-Width Equal 3-Segment Tactile Switch */}
              <div className="grid grid-cols-3 gap-2" role="group" aria-label={`تصنيف ${task.title}`}>
                {(['now', 'shorten', 'defer'] as BucketKey[]).map((bk) => {
                  const isSelected = chosen === bk;
                  const Icon = BUCKET_META[bk].icon;
                  return (
                    <button
                      key={bk}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => assignBucket(task.id, bk)}
                      className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] sm:text-xs font-bold transition ${
                        isSelected ? BUCKET_META[bk].activeCls : BUCKET_META[bk].idleCls
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{BUCKET_META[bk].title}</span>
                    </button>
                  );
                })}
              </div>

              {feedback && (
                <p
                  className={`rounded-xl px-3 py-2 text-[11px] font-bold leading-relaxed ${
                    feedback.ok
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
                      : 'bg-amber-50 text-amber-900 border border-amber-200/80'
                  }`}
                >
                  {feedback.text}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick 1-Tap Justification + Crystal-Clear Save Bar */}
      <div className="studio-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="priority-reason" className="text-sm font-bold text-[#0F1D4A]">
              علّلي قرارك في سطر واحد (أو اختاري تعليلًا جاهزًا بنقرة واحدة)
            </label>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0D9488]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>اختيار سريع</span>
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {QUICK_JUSTIFICATIONS.map((preset, i) => {
              const active = justification.trim() === preset;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    soundEngine.playTick();
                    setJustification(preset);
                    setSaveError('');
                  }}
                  className={`rounded-xl border px-3 py-2 text-right text-xs font-bold transition ${
                    active
                      ? 'border-[#2553EB] bg-[#EBF3FF] text-[#2553EB]'
                      : 'border-[#DCE5F2] bg-white text-[#4B5D8A] hover:border-[#2553EB]/50'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>

          <textarea
            id="priority-reason"
            rows={2}
            value={justification}
            onChange={(e) => {
              setJustification(e.target.value);
              setSaveError('');
            }}
            placeholder="أو اكتبي تعليلك الخاص هنا..."
            className="luxury-input w-full rounded-xl px-4 py-3 text-sm"
          />
        </div>

        {/* Live 2-Step Completion Checklist (Never Silent!) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F8FBFF] border border-[#DCE5F2] px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className={allSorted ? 'text-emerald-700' : 'text-[#526591]'}>
              {allSorted ? '✓' : '○'} فرز المهام الأربع ({sortedCount}/{PRIORITY_TASKS.length})
            </span>
            <span className={hasJustification ? 'text-emerald-700' : 'text-[#526591]'}>
              {hasJustification ? '✓' : '○'} تعليل القرار
            </span>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className={`inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-2xl px-7 py-3 text-sm sm:text-base font-bold text-white shadow-lg transition ${
              allSorted && hasJustification
                ? 'bg-gradient-to-l from-[#2553EB] to-[#0D9488] shadow-[#2553EB]/25 hover:scale-[1.02]'
                : 'bg-[#64748B] hover:bg-[#475569]'
            } disabled:opacity-60`}
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>{saving ? 'جارٍ الحفظ...' : 'حفظ الأولويات والانتقال لمختبر الزمن'}</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>

        {saveError && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700">
            {saveError}
          </p>
        )}
      </div>
    </motion.div>
  );
};
