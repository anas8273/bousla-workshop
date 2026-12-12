import { useDraftState } from '../../lib/workshopDraft';
import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Target, Sparkles, CheckCircle2, ArrowLeft, RotateCw, RefreshCw } from 'lucide-react';
import type { GoalStationData } from '../../../shared/types';
import { api } from '../../lib/api';
import { soundEngine } from '../../lib/sound';
import { burstCelebration } from '../../lib/confetti';
import { SpotlightCard } from '../SpotlightCard';

interface StationGoalProps {
  initialData?: Partial<GoalStationData>;
  initialAiFeedback?: string;
  initialSelfCheck?: Partial<Record<'observable' | 'individual', boolean>>;
  defaultLessonTopic?: string;
  defaultGrade?: string;
  onSave: (data: GoalStationData, selfCheck: Record<string, boolean>, aiFeedback: string) => Promise<void>;
}

const QUICK_VERBS = [
  'أن تحدد الطالبة الفكرة الرئيسة وتستدل بعبارة من النص',
  'أن تصنّف الطالبة أربع جمل جديدة مع ذكر السبب',
  'أن تحل الطالبة ثلاث مسائل وتشرح خطوات الحل',
  'أن تقارن الطالبة بين مفهومين في جدول من نقطتين',
];

const QUICK_EVIDENCES = [
  'بطاقة خروج فردية من سؤالين في آخر ٣ دقائق',
  'حل مثال جديد فرديًا مع ذكر السبب خلال دقيقتين',
  'تصنيف ٣ أمثلة جديدة فرديًا على البطاقة الختامية',
];

const MATCH_CHOICES = [
  {
    id: 'copy-board',
    label: 'نسخ تعريف الفكرة الرئيسة من السبورة في الدفتر',
    isIdeal: false,
    note: 'النسخ يكشف النقل لا قدرة الطالبة على استخراج الفكرة الرئيسة من فقرة جديدة.',
  },
  {
    id: 'exit-ticket',
    label: 'تحديد الفكرة الرئيسة لفقرة جديدة وكتابة عبارة داعمة من النص في بطاقة خروج فردية',
    isIdeal: true,
    note: 'إصابة دقيقة ١٠٠٪! هذا الدليل يطابق الفعلين المطلوبين (التحديد + الاستدلال) ويكشف أداء كل طالبة فرديًا.',
  },
  {
    id: 'group-poster',
    label: 'إعداد لوحة جماعية تعرضها متحدثة واحدة عن كل مجموعة',
    isIdeal: false,
    note: 'العرض الجماعي لا يضمن معرفة قدرة كل طالبة على حدة.',
  },
];

export const StationGoal: React.FC<StationGoalProps> = ({
  initialData,
  initialAiFeedback = '',
  initialSelfCheck,
  defaultLessonTopic = '',
  defaultGrade = '',
  onSave,
}) => {
  const [data, setData] = useDraftState<GoalStationData>('data', {
    matchSelectedId: initialData?.matchSelectedId || '',
    subjectOrTopic: initialData?.subjectOrTopic || defaultLessonTopic,
    gradeLevel: initialData?.gradeLevel || defaultGrade,
    goalStatement: initialData?.goalStatement || '',
    studentAction: initialData?.studentAction || '',
    evidenceTask: initialData?.evidenceTask || '',
    acceptanceCriterion: initialData?.acceptanceCriterion || '',
  });
  const [flippedCard, setFlippedCard] = useState(false);
  const [selfCheck, setSelfCheck] = useDraftState('selfCheck', { observable: initialSelfCheck?.observable === true, individual: initialSelfCheck?.individual === true });
  const [aiResult, setAiResult] = useState<{ feedback: string; suggestion: string } | null>(
    initialAiFeedback ? { feedback: initialAiFeedback, suggestion: '' } : null
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');

  const selectedMatch = MATCH_CHOICES.find((m) => m.id === data.matchSelectedId);

  const accuracy = [Boolean(data.matchSelectedId), data.goalStatement.trim().length >= 6,
    data.evidenceTask.trim().length >= 5, selfCheck.observable && selfCheck.individual].filter(Boolean).length * 25;

  const handleAiRefine = async () => {
    if (!data.goalStatement.trim()) return;
    soundEngine.playTick();
    setAiLoading(true);
    setActionError('');
    try {
      const res = await api.aiRefine({
        station: 'goal',
        text: `${data.goalStatement} — الدليل: ${data.evidenceTask}`,
        context: data.subjectOrTopic,
      });
      setAiResult(res);
      soundEngine.playSuccess();
    } catch (e: any) {
      setActionError(e?.message || 'تعذر الاتصال بالموجّه الذكي حاليًا، يمكنك متابعة الحفظ مباشرة.');
    } finally {
      setAiLoading(false);
    }
  };

  const matchHeading = useRef<HTMLHeadingElement>(null);
  const hasGoal = data.goalStatement.trim().length >= 6;
  const hasEvidence = data.evidenceTask.trim().length >= 5;
  const canSave = Boolean(data.matchSelectedId) && hasGoal && hasEvidence && selfCheck.observable && selfCheck.individual;

  const handleSave = async () => {
    if (!data.matchSelectedId) {
      setActionError('أكملي تحدي المطابقة باختيار الدليل الأدق. ستبقى إجاباتكِ محفوظة في الحقول.');
      matchHeading.current?.focus({ preventScroll: true });
      matchHeading.current?.scrollIntoView({ block: 'center' });
      return;
    }
    if (!hasGoal) {
      soundEngine.playAlert();
      setActionError('يرجى كتابة هدف التعلم القابل للملاحظة أو اختيار قالب جاهز بنقرة واحدة.');
      return;
    }
    if (!hasEvidence) {
      soundEngine.playAlert();
      setActionError('يرجى كتابة دليل التحقق الفردي أو اختيار دليل سريع بنقرة واحدة أدناه.');
      return;
    }
    if (!selfCheck.observable || !selfCheck.individual) {
      setActionError('راجعي الهدف ودليل التحقق ثم أكّدي المحكّين قبل الحفظ.');
      return;
    }
    setSaving(true);
    setActionError('');
    try {
      await onSave(data, selfCheck, aiResult?.feedback || initialAiFeedback);
      soundEngine.playSuccess();
      burstCelebration();
    } catch (e: any) {
      setActionError(e?.message || 'تعذر حفظ مخرج المحطة، يرجى المحاولة مجددًا.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-4xl space-y-6">
      {/* Visual Hero Banner + Live Target Radar */}
      <div className="studio-card relative overflow-hidden rounded-3xl border-[#2553EB]/20">
        <div className="relative flex w-full items-end min-h-44 sm:min-h-52">
          <img src="/media/scene-goal.jpg" alt="مشهد المحطة الأولى: حددي الوجهة" className="absolute inset-0 h-full w-full object-cover" />
          <div
            className="absolute inset-0"
            style={{
              background: 'linear-gradient(180deg, rgba(15, 29, 74, 0.46) 0%, rgba(15, 29, 74, 0.80) 100%)',
            }}
          />

          <div className="relative w-full flex flex-wrap items-end justify-between gap-3 p-4 sm:p-6">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-[#10234F]/70 px-3 py-1 text-xs font-bold text-white backdrop-blur-md">
                <Target className="h-3.5 w-3.5 text-amber-300" />
                المحطة ١ من ٤ • رادار الوجهة
              </span>
              <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-white">حددي الوجهة</h2>
              <p className="mt-1 text-xs sm:text-sm text-white">
                اضبطي رادار الهدف القابل للملاحظة واربطيه بدليل تحقق فردي سريع.
              </p>
            </div>

            {/* Live Target Accuracy Radar Gauge */}
            <div className="flex items-center gap-3 rounded-2xl border border-white/25 bg-[#0F1D4A]/80 px-4 py-2.5 backdrop-blur-xl">
              <div className="relative h-12 w-12">
                <svg viewBox="0 0 48 48" className="h-full w-full -rotate-90">
                  <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(148,184,255,0.2)" strokeWidth="4" />
                  <circle
                    cx="24"
                    cy="24"
                    r="20"
                    fill="none"
                    stroke={accuracy >= 85 ? '#2DD4BF' : '#F59E0B'}
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray={`${(accuracy / 100) * 125.6} 125.6`}
                    className="transition-all duration-500"
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-white">
                  {accuracy}٪
                </span>
              </div>
              <div className="leading-tight">
                <span className="block text-[11px] font-bold text-teal-300">اكتمال النشاط</span>
                <span className="text-xs text-sky-100/80">
                  {accuracy === 100 ? 'العناصر مكتملة ✓' : 'أكملي العناصر'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive 3D Flip-Card Demo + Evidence Matcher */}
      <div className="grid gap-5 md:grid-cols-12">
        {/* 3D Interactive Flip Card */}
        <div className="md:col-span-5 perspective-1000">
          <button
            type="button"
            onClick={() => {
              soundEngine.playTick();
              setFlippedCard((f) => !f);
            }}
            aria-pressed={flippedCard}
            className={`relative grid h-full min-h-[210px] w-full text-right preserve-3d transition-transform duration-700 motion-reduce:duration-0 ${
              flippedCard ? 'rotate-y-180' : ''
            }`}
          >
            {/* Front: Vague Goal (Unified Sunlit Palette) */}
            <div aria-hidden={flippedCard} className="backface-hidden col-start-1 row-start-1 flex flex-col gap-3 justify-between rounded-3xl border-2 border-rose-200 bg-gradient-to-br from-[#FFF7F7] via-white to-[#FFE8EC] p-6 shadow-lg">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-700 border border-rose-200">
                  قبل التعديل (هدف عام)
                </span>
                <RotateCw className="h-4 w-4 text-rose-500 animate-spin" style={{ animationDuration: '8s' }} />
              </div>
              <p className="text-lg font-extrabold leading-relaxed text-[#0F1D4A]">
                «أن تفهم الطالبة الفكرة الرئيسة في النص.»
              </p>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2553EB]">
                <span>اضغطي لقلب البطاقة ورؤية التحويل الذكي ↻</span>
              </span>
            </div>

            {/* Back: Observable Goal (Unified Sunlit Emerald Palette) */}
            <div aria-hidden={!flippedCard} className="backface-hidden rotate-y-180 col-start-1 row-start-1 flex flex-col gap-3 justify-between rounded-3xl border-2 border-emerald-300 bg-gradient-to-br from-[#F0FDFA] via-white to-[#DCFCE7] p-6 shadow-lg">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 border border-emerald-200">
                  بعد التعديل (قابل للملاحظة ✓)
                </span>
                <RotateCw className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="text-base font-extrabold leading-relaxed text-[#0F1D4A]">
                «تحدد الطالبة الفكرة الرئيسة لفقرة جديدة وتستشهد بعبارة مناسبة في بطاقة خروج فردية.»
              </p>
              <span className="text-xs font-bold text-[#0D9488]">فعل مرصود + دليل فردي = وجهة واضحة ✓</span>
            </div>
          </button>
        </div>

        {/* Interactive Evidence Matcher */}
        <SpotlightCard accent="cyan" className="md:col-span-7 rounded-3xl p-6">
          <h3 ref={matchHeading} tabIndex={-1} className="text-base font-bold text-[#0F1D4A]">١. تحدي المطابقة السريع: اختاري الدليل الأدق</h3>
          <div className="mt-3 space-y-2.5">
            {MATCH_CHOICES.map((choice) => {
              const active = data.matchSelectedId === choice.id;
              return (
                <button
                  key={choice.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playTick();
                    if (choice.isIdeal) soundEngine.playSuccess();
                    setData((d) => ({ ...d, matchSelectedId: choice.id }));
                  }}
                  className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-right text-xs sm:text-sm font-semibold transition ${
                    active
                      ? choice.isIdeal
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-950 shadow-sm'
                        : 'border-amber-400 bg-amber-50 text-amber-950'
                      : 'border-[#DCE5F2] bg-white text-[#0F1D4A] hover:border-[#2553EB]/50'
                  }`}
                >
                  <span>{choice.label}</span>
                  {active && (
                    <span className="shrink-0 text-xs font-bold text-[#0D9488]">
                      {choice.isIdeal ? '✓ مطابق' : 'راجعي'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {selectedMatch && (
            <p
              className={`mt-3 rounded-xl px-3.5 py-2 text-xs font-bold ${
                selectedMatch.isIdeal ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'
              }`}
            >
              {selectedMatch.note}
            </p>
          )}
        </SpotlightCard>
      </div>

      {/* Tactile Quick-Builder + Bousla AI */}
      <SpotlightCard accent="cobalt" enableTilt={false} className="rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#0F1D4A]">٢. صمّمي هدف درسك القادم (لـ «بوصلة حصتي»)</h3>
          <span className="text-xs font-bold text-[#2553EB]">انقري قالبًا جاهزًا أو اكتبي هدفك مباشرة</span>
        </div>

        {/* 1-Tap Quick Verb Chips */}
        <div className="flex flex-wrap gap-2">
          {QUICK_VERBS.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                soundEngine.playTick();
                setData((d) => ({ ...d, goalStatement: v }));
              }}
              className="rounded-full border border-[#2553EB]/25 bg-[#F4F8FF] px-3 py-1.5 text-xs font-bold text-[#2553EB] transition hover:bg-[#2553EB] hover:text-white"
            >
              + {v}
            </button>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="stationgoal-data-subjectortopic" className="block text-xs font-bold text-[#4B5D8A]">مادة أو موضوع الدرس</label>
            <input id="stationgoal-data-subjectortopic"
              type="text"
              value={data.subjectOrTopic}
              onChange={(e) => setData((d) => ({ ...d, subjectOrTopic: e.target.value }))}
              placeholder="مثال: لغتي — الفكرة الرئيسة"
              className="luxury-input mt-1.5 w-full rounded-xl px-4 py-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="stationgoal-data-gradelevel" className="block text-xs font-bold text-[#4B5D8A]">الصف الدراسي (اختياري)</label>
            <input id="stationgoal-data-gradelevel"
              type="text"
              value={data.gradeLevel}
              onChange={(e) => setData((d) => ({ ...d, gradeLevel: e.target.value }))}
              placeholder="مثال: الرابع الابتدائي"
              className="luxury-input mt-1.5 w-full rounded-xl px-4 py-3 text-sm"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="stationgoal-data-goalstatement" className="block text-xs font-bold text-[#4B5D8A]">هدف التعلم القابل للملاحظة *</label>
            <textarea id="stationgoal-data-goalstatement"
              rows={2}
              value={data.goalStatement}
              onChange={(e) => setData((d) => ({ ...d, goalStatement: e.target.value }))}
              placeholder="مثال: أن تحدد الطالبة الفكرة الرئيسة لفقرة جديدة وتدعمها بعبارة..."
              className="luxury-input mt-1.5 w-full rounded-xl px-4 py-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="stationgoal-data-evidencetask" className="block text-xs font-bold text-[#4B5D8A]">دليل التحقق الفردي السريع *</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {QUICK_EVIDENCES.map((ev) => (
                <button
                  key={ev}
                  type="button"
                  onClick={() => {
                    soundEngine.playTick();
                    setData((d) => ({ ...d, evidenceTask: ev }));
                    setActionError('');
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    data.evidenceTask.trim() === ev
                      ? 'border-[#0D9488] bg-[#F0FDFA] text-[#0D9488]'
                      : 'border-[#DCE5F2] bg-white text-[#526591] hover:border-[#0D9488]/50'
                  }`}
                >
                  + {ev}
                </button>
              ))}
            </div>
            <textarea id="stationgoal-data-evidencetask"
              rows={2}
              value={data.evidenceTask}
              onChange={(e) => {
                setData((d) => ({ ...d, evidenceTask: e.target.value }));
                setActionError('');
              }}
              placeholder="مثال: بطاقة خروج فردية من سؤالين في آخر ٣ دقائق"
              className="luxury-input mt-1.5 w-full rounded-xl px-4 py-3 text-sm"
            />
          </div>
        </div>

        <fieldset className="space-y-2 rounded-xl bg-blue-50 p-4">
          <legend className="text-sm font-bold">مراجعتي قبل الحفظ</legend>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selfCheck.observable} onChange={e => setSelfCheck(s => ({...s, observable:e.target.checked}))}/>حدّدتُ فعلًا يمكن ملاحظته.</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selfCheck.individual} onChange={e => setSelfCheck(s => ({...s, individual:e.target.checked}))}/>يُظهر الدليل أداء كل طالبة على حدة.</label>
        </fieldset>
        {/* Bousla AI Smart Refine */}
        <div className="rounded-2xl border border-[#2553EB]/25 bg-gradient-to-l from-[#EEF4FF] to-[#F0FDFA] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0F1D4A]">
              <Sparkles className="h-4 w-4 text-[#2553EB]" />
              <span>الموجّه التربوي الذكي (بوصلة AI)</span>
            </div>
            <button
              type="button"
              disabled={aiLoading || !data.goalStatement.trim()}
              onClick={handleAiRefine}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#2553EB] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#1D44C8] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
              <span>{aiLoading ? 'جارٍ المراجعة...' : '✨ حسّن صياغتي بذكاء'}</span>
            </button>
          </div>
          {aiResult && (
            <div className="mt-3 space-y-2 text-sm">
              <p className="text-[#1E3A8A] leading-relaxed font-medium">{aiResult.feedback}</p>
              {aiResult.suggestion && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE5F2] bg-white p-3">
                  <p className="font-bold text-[#0F1D4A] flex-1">{aiResult.suggestion}</p>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playTick();
                      setData((d) => ({ ...d, goalStatement: aiResult.suggestion }));
                    }}
                    className="shrink-0 rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0F766E]"
                  >
                    اعتماد الصياغة
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {actionError && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700">
            {actionError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F8FBFF] border border-[#DCE5F2] px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className={data.matchSelectedId ? 'text-emerald-700' : 'text-[#526591]'}>
              {data.matchSelectedId ? '✓' : '○'} تحدي المطابقة
            </span>
            <span className={hasGoal ? 'text-emerald-700' : 'text-[#526591]'}>
              {hasGoal ? '✓' : '○'} هدف التعلم
            </span>
            <span className={hasEvidence ? 'text-emerald-700' : 'text-[#526591]'}>
              {hasEvidence ? '✓' : '○'} دليل التحقق الفردي
            </span>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className={`inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-2xl px-7 py-3 text-sm sm:text-base font-bold text-white shadow-lg transition ${
              canSave
                ? 'bg-gradient-to-l from-[#2553EB] to-[#0D9488] shadow-[#2553EB]/25 hover:scale-[1.02]'
                : 'bg-[#64748B] hover:bg-[#475569]'
            } disabled:opacity-60`}
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>{saving ? 'جارٍ الحفظ...' : 'تثبيت الوجهة والانتقال للمحطة ٢'}</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>
      </SpotlightCard>
    </motion.div>
  );
};
