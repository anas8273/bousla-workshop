import { useDraftState } from '../../lib/workshopDraft';
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Clock, Zap, Plus, Minus, CheckCircle2, ArrowLeft, AlertTriangle, RotateCcw, Sparkles } from 'lucide-react';
import { DEFAULT_TIME_SEGMENTS } from '../../../shared/workshopContent';
import { parsePositiveMinutes } from '../../../shared/analytics';
import type { TimeSegment, TimeStationData } from '../../../shared/types';
import { getTimeError } from '../../../shared/stationRules';
import { soundEngine } from '../../lib/sound';
import { burstCelebration } from '../../lib/confetti';
import { SpotlightCard } from '../SpotlightCard';

interface StationTimeProps {
  initialData?: Partial<TimeStationData>;
  onSave: (data: TimeStationData) => Promise<void>;
}

const QUICK_TIME_REASONS = [
  'استثمرت دقيقتين من الهامش المرن وبقي وقت التطبيق المستقل وبطاقة التحقق محميًا بالكامل.',
  'اختصرت من التمهيد دقيقتين لتعويض الطارئ دون المساس بوقت غلق الدرس والتقويم.',
  'أعدت توزيع الدقائق بحيث يظل وقت التعلم الفعلي والتقويم الختامي أولوية لا تُمس.',
];

function distributeForDuration(targetMinutes: number): TimeSegment[] {
  if (targetMinutes === 40) {
    const preset40 = [3, 7, 9, 11, 5, 3, 2];
    return DEFAULT_TIME_SEGMENTS.map((seg, idx) => ({ ...seg, minutes: preset40[idx] ?? seg.minutes }));
  }
  if (targetMinutes === 45) {
    return DEFAULT_TIME_SEGMENTS.map((seg) => ({ ...seg }));
  }
  const baseTotal = DEFAULT_TIME_SEGMENTS.reduce((a, b) => a + b.minutes, 0);
  const scaled = DEFAULT_TIME_SEGMENTS.map((seg) => ({
    ...seg,
    minutes: Math.max(1, Math.round((seg.minutes / baseTotal) * targetMinutes)),
  }));
  const currentSum = scaled.reduce((a, b) => a + b.minutes, 0);
  const delta = targetMinutes - currentSum;
  if (delta !== 0) {
    const targetSeg = scaled.find((s) => s.id === 'independent') || scaled[0];
    targetSeg.minutes = Math.max(1, targetSeg.minutes + delta);
  }
  return scaled;
}

function buildDynamicRationales(initial: TimeSegment[], current: TimeSegment[]): string[] {
  const initMap = new Map(initial.map((s) => [s.id, s]));
  const reduced: { id: string; label: string; diff: number }[] = [];
  const increased: { id: string; label: string; diff: number }[] = [];

  for (const seg of current) {
    const prev = initMap.get(seg.id);
    if (!prev) continue;
    const d = seg.minutes - prev.minutes;
    if (d < 0) reduced.push({ id: seg.id, label: seg.label, diff: Math.abs(d) });
    if (d > 0) increased.push({ id: seg.id, label: seg.label, diff: d });
  }

  const protectedCore = ['ممارسة مستقلة', 'تقويم وختام'].filter((lbl) => !reduced.some((r) => r.label === lbl));
  const coreText = protectedCore.length
    ? `وبقي وقت ${protectedCore.join(' و')} محميًا بالكامل`
    : 'مع الحفاظ على توازن الحصة وإغلاقها';

  if (reduced.length === 0) {
    return [
      'حافظت على توزيع متوازن للحصة بحيث يظل وقت الممارسة المستقلة والتقويم والختام محميًا.',
    ];
  }

  const reducedText = reduced.map((r) => `${r.label} (${r.diff} د)`).join(' و');
  const incText = increased.length
    ? `لتغطية الزيادة في ${increased.map((i) => `${i.label} (+${i.diff} د)`).join(' و')}`
    : 'لضبط توازن الحصة';

  const suggestions = [`اختصرت من ${reducedText} ${incText} ${coreText}.`];

  const onlyBufferReduced = reduced.length === 1 && reduced[0].id === 'buffer';
  if (onlyBufferReduced) {
    suggestions.push(
      `استثمرت ${reduced[0].diff} دقيقة من الهامش المرن ${incText} دون المساس بوقت الممارسة المستقلة أو التقويم.`
    );
  } else {
    suggestions.push(
      `أعدت توزيع الوقت بتخفيض ${reducedText} لحماية جوهر التعلم والتحقق الفردي قبل نهاية الحصة.`
    );
  }

  return suggestions;
}

export const StationTime: React.FC<StationTimeProps> = ({ initialData, onSave }) => {
  const [totalDuration, setTotalDuration] = useDraftState<number>('totalDuration', initialData?.totalDuration || 45);
  const [totalInput, setTotalInput] = useDraftState<string>('totalInput', String(initialData?.totalDuration || 45));
  const [segments, setSegments] = useDraftState<TimeSegment[]>('segments', 
    initialData?.adjustedSegments?.length
      ? initialData.adjustedSegments
      : DEFAULT_TIME_SEGMENTS.map((s) => ({ ...s }))
  );
  const [initialSnapshot, setInitialSnapshot] = useDraftState<TimeSegment[]>('initialSnapshot', 
    initialData?.initialSegments?.length
      ? initialData.initialSegments
      : DEFAULT_TIME_SEGMENTS.map((s) => ({ ...s }))
  );
  const [emergencyTriggered, setEmergencyTriggered] = useDraftState<boolean>('emergencyTriggered', Boolean(initialData?.emergencyTriggered));
  const [adjustmentReason, setAdjustmentReason] = useDraftState<string>('adjustmentReason', initialData?.adjustmentReason || '');
  const inputError = parsePositiveMinutes(totalInput) !== totalDuration ? 'أدخلي مدة حصة صحيحة بين ١٠ و١٨٠ دقيقة.' : '';
  const [segmentInputs, setSegmentInputs] = useDraftState<Record<string, string>>('segmentInputs', {});
  const invalidSegment = Object.values(segmentInputs).some(raw => parsePositiveMinutes(raw) === null);
  const [saveError, setSaveError] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const sum = segments.reduce((acc, s) => acc + s.minutes, 0);
  const diff = totalDuration - sum;
  const isBalanced = diff === 0;

  const updateTotalDuration = (raw: string) => {
    setTotalInput(raw);
    const parsed = parsePositiveMinutes(raw);
    if (parsed === null || parsed < 10 || parsed > 180) {
      return;
    }
    if (parsed !== totalDuration) setEmergencyTriggered(false);
    setTotalDuration(parsed);
  };

  const updateSegment = (id: string, deltaOrRaw: number | string, isDelta = false) => {
    soundEngine.playTick();
    setSaveError('');
    const previous = segments.find(s => s.id === id)!;
    const minutes = isDelta
      ? Math.min(240, Math.max(0, previous.minutes + Number(deltaOrRaw)))
      : parsePositiveMinutes(deltaOrRaw);
    const raw = isDelta ? String(minutes) : String(deltaOrRaw);
    setSegmentInputs(values => ({ ...values, [id]: raw }));
    if (minutes === null) return;
    const next = segments.map(s => s.id === id ? { ...s, minutes } : s);
    setSegments(next);
    if (emergencyTriggered && next.reduce((total, s) => total + s.minutes, 0) === totalDuration && sum !== totalDuration) {
      soundEngine.playSuccess();
      burstCelebration();
    }
  };

  const triggerEmergency = () => {
    if (inputError || invalidSegment || !isBalanced || !segments.some(s => ['guided', 'independent'].includes(s.id) && s.minutes > 0) || !segments.some(s => s.id === 'assessment' && s.minutes > 0)) {
      setSaveError('وازني الخطة الأولى، وخصّصي وقتًا للممارسة والتحقق قبل تشغيل الطارئ.');
      return;
    }
    setSaveError('');
    soundEngine.playAlert();
    setSegmentInputs({});
    setInitialSnapshot(segments.map((s) => ({ ...s })));
    setEmergencyTriggered(true);
    setSegments((prev) => prev.map((s) => (s.id === 'transitions' ? { ...s, minutes: s.minutes + 2 } : s)));
  };

  const distributeToCurrentDuration = () => {
    soundEngine.playTick();
    const next = distributeForDuration(totalDuration);
    setSegments(next);
    setSegmentInputs({});
    setInitialSnapshot(next.map((s) => ({ ...s })));
    setAdjustmentReason('');
    setSaveError('');
    setEmergencyTriggered(false);
  };

  const resetDefault = () => {
    soundEngine.playTick();
    setTotalDuration(45);
    setTotalInput('45');
    setSegments(DEFAULT_TIME_SEGMENTS.map((s) => ({ ...s })));
    setSegmentInputs({});
    setAdjustmentReason('');
    setInitialSnapshot(DEFAULT_TIME_SEGMENTS.map(s => ({ ...s })));
    setSaveError('');
    setEmergencyTriggered(false);
  };

  const [isPresetReason, setIsPresetReason] = useState(false);

  const dynamicRationales = buildDynamicRationales(initialSnapshot, segments);

  useEffect(() => {
    if (isPresetReason && adjustmentReason.trim() && !dynamicRationales.includes(adjustmentReason.trim())) {
      setAdjustmentReason('');
      setIsPresetReason(false);
    }
  }, [isPresetReason, adjustmentReason, dynamicRationales]);

  const hasReason = adjustmentReason.trim().length >= 5;

  const handleSave = async () => {
    const plan = { totalDuration, initialSegments: initialSnapshot, adjustedSegments: segments, emergencyTriggered, adjustmentReason: adjustmentReason.trim() };
    const issue = inputError || (invalidSegment && 'أدخلي دقائق صحيحة لكل مرحلة.') || getTimeError(plan);
    if (issue) {
      setSaveError(issue);
      soundEngine.playAlert();
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      await onSave(plan);
      soundEngine.playSuccess();
      burstCelebration();
    } catch (e: any) {
      setSaveError(e?.message || 'تعذر حفظ مخطط الزمن، يرجى المحاولة مجددًا.');
    } finally {
      setSaving(false);
    }
  };

  // Compute SVG Radial Clock Dial Arcs
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  let accumulated = 0;
  const denom = Math.max(sum, totalDuration, 1);

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-4xl space-y-6">
      {/* Visual Time Lab Banner + Glowing 45-Min Radial Clock Dial */}
      <div className="studio-card overflow-hidden rounded-3xl">
        <div className="relative h-40 sm:h-48 w-full">
          <img src="/media/scene-time.jpg" alt="مختبر الساعة الزمنية" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F1D4A]/90 via-[#0F1D4A]/40 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-6 text-white">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-bold backdrop-blur-md">
              <Clock className="h-3.5 w-3.5" />
              المحطة ٣ من ٤ • مختبر الساعة الزمنية
            </span>
            <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold">صمّمي زمن الحصة بمرونة</h2>
          </div>
        </div>

        <div className="p-6 sm:p-8 grid items-center gap-6 md:grid-cols-12">
          <div className="md:col-span-7 space-y-4">
            <p className="text-sm text-[#4B5D8A] leading-relaxed font-medium">
              راقبي الساعة الحلقية تتشكل حيًا مع كل دقيقة، ثم اختبري مرونة خطتك أمام حدث طارئ مفاجئ!
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor="lesson-duration" className="text-xs font-bold text-[#4B5D8A]">مدة الحصة:</label>
              <input
                type="text"
                inputMode="numeric"
                id="lesson-duration"
                value={totalInput}
                onChange={(e) => updateTotalDuration(e.target.value)}
                className="luxury-input w-20 rounded-xl px-3 py-2 text-center text-sm font-bold"
              />
              <span className="text-xs font-semibold text-[#526591]">دقيقة</span>
              <button
                type="button"
                onClick={distributeToCurrentDuration}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#2553EB]/30 bg-[#EBF3FF] px-3 text-xs font-bold text-[#2553EB] transition hover:bg-[#2553EB] hover:text-white"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>وزّعي على مدتي الحالية ({totalDuration} د)</span>
              </button>
              <button
                type="button"
                onClick={resetDefault}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#DCE5F2] bg-white px-3 text-xs font-bold text-[#526591] transition hover:border-[#2553EB] hover:text-[#2553EB]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>استعادة مثال ٤٥ دقيقة</span>
              </button>
            </div>
            {inputError && <p className="text-xs font-bold text-rose-600">{inputError}</p>}

            {/* Emergency Trigger Card */}
            <div
              className={`rounded-2xl border p-4 transition-all ${
                emergencyTriggered ? 'border-amber-300 bg-amber-50' : 'border-[#DCE5F2] bg-[#F8FBFF]'
              }`}
            >
              {saveError && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700">
            {saveError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {emergencyTriggered ? (
                    <AlertTriangle className="h-5 w-5 text-amber-600 animate-bounce" />
                  ) : (
                    <Zap className="h-5 w-5 text-amber-500" />
                  )}
                  <span className="text-xs sm:text-sm font-bold text-[#0F1D4A]">
                    {emergencyTriggered
                      ? '⚡ حدث طارئ: تأخر توزيع الأدوات دقيقتين! أعيدي التوازن الآن'
                      : 'جاهزة لاختبار مرونة خطتك أمام طارئ صفي؟'}
                  </span>
                </div>
                {!emergencyTriggered && (
                  <button
                    type="button"
                    onClick={triggerEmergency}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-white shadow-md hover:bg-amber-600"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>تشغيل الحدث الطارئ (+٢ د)</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Left Side: Glowing 45-Min Radial SVG Clock Dial */}
          <div className="md:col-span-5 flex flex-col items-center justify-center">
            <div className="relative flex h-56 w-56 items-center justify-center">
              {diff < 0 && (
                <div className="animate-shockwave pointer-events-none absolute inset-0 rounded-full border-4 border-rose-500/70" />
              )}
              <svg viewBox="0 0 210 210" className="h-full w-full -rotate-90">
                <circle cx="105" cy="105" r={radius} fill="none" stroke="#E6EFFC" strokeWidth="18" />
                {segments.map((seg) => {
                  const arcLen = (seg.minutes / denom) * circumference;
                  const offset = -accumulated;
                  accumulated += arcLen;
                  if (seg.minutes === 0) return null;
                  return (
                    <circle
                      key={seg.id}
                      cx="105"
                      cy="105"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="18"
                      strokeDasharray={`${Math.max(0, arcLen - 2)} ${circumference}`}
                      strokeDashoffset={offset}
                      className="transition-all duration-500"
                    />
                  );
                })}
              </svg>

              {/* Center Dial Readout */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-3xl font-bold text-[#0F1D4A]">
                  {sum} <span className="text-base text-[#526591]">/ {totalDuration}</span>
                </span>
                <span
                  className={`mt-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    isBalanced
                      ? 'bg-emerald-100 text-emerald-800'
                      : diff > 0
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-rose-100 text-rose-800 animate-pulse'
                  }`}
                >
                  {inputError || invalidSegment
                    ? 'راجعي الدقائق المدخلة'
                    : isBalanced
                    ? 'متوازنة حسابيًا ✓'
                    : diff > 0
                    ? `متبقي ${diff} د`
                    : Math.abs(diff) === 1
                    ? 'تجاوزتِ المدة بدقيقة واحدة'
                    : Math.abs(diff) === 2
                    ? 'تجاوزتِ المدة بدقيقتين'
                    : `تجاوزتِ المدة بـ ${Math.abs(diff)} دقائق`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tactile Segment Steppers Grid */}
      <div className="grid gap-3 sm:grid-cols-2">
        {segments.map((seg) => (
          <div key={seg.id} className="studio-card flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-2xl p-4">
            <div className="flex items-center gap-3">
              <span className="h-4 w-4 shrink-0 rounded-full shadow-xs" style={{ backgroundColor: seg.color }} />
              <div>
                <p className="text-sm font-bold text-[#0F1D4A]">{seg.label}</p>
                {seg.optional && <span className="text-[11px] font-semibold text-[#0D9488]">مرن عند الطوارئ</span>}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={`إنقاص ${seg.label}`}
                onClick={() => updateSegment(seg.id, -1, true)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#DCE5F2] bg-[#F8FBFF] text-[#0F1D4A] transition hover:border-[#2553EB] hover:bg-[#2553EB] hover:text-white"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                type="text"
                inputMode="numeric"
                aria-label={`دقائق ${seg.label}`}
                aria-invalid={segmentInputs[seg.id] !== undefined && parsePositiveMinutes(segmentInputs[seg.id]) === null}
                value={segmentInputs[seg.id] ?? seg.minutes}
                onChange={(e) => updateSegment(seg.id, e.target.value, false)}
                className="luxury-input w-14 rounded-xl py-2 text-center text-sm font-bold"
              />
              <button
                type="button"
                aria-label={`زيادة ${seg.label}`}
                onClick={() => updateSegment(seg.id, 1, true)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#DCE5F2] bg-[#F8FBFF] text-[#0F1D4A] transition hover:border-[#2553EB] hover:bg-[#2553EB] hover:text-white"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Explanation + Save */}
      <SpotlightCard accent="cobalt" enableTilt={false} className="rounded-3xl p-6 space-y-4">
        <div className="space-y-2.5">
          <label htmlFor="stationtime-adjustmentreason" className="block text-sm font-bold text-[#0F1D4A]">
            فسّري قرار تعديلك الزمني (أو اختاري تفسيرًا جاهزًا بنقرة واحدة)
          </label>
          <div className="flex flex-wrap gap-2">
            {dynamicRationales.map((preset, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  soundEngine.playTick();
                  setAdjustmentReason(preset);
                  setIsPresetReason(true);
                  setSaveError('');
                }}
                className={`rounded-xl border px-3 py-2 text-right text-xs font-bold transition ${
                  adjustmentReason.trim() === preset
                    ? 'border-[#2553EB] bg-[#EBF3FF] text-[#2553EB]'
                    : 'border-[#DCE5F2] bg-white text-[#4B5D8A] hover:border-[#2553EB]/50'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <textarea id="stationtime-adjustmentreason"
            rows={2}
            value={adjustmentReason}
            onChange={(e) => {
              setAdjustmentReason(e.target.value);
              setIsPresetReason(false);
              setSaveError('');
            }}
            placeholder="أو اكتبي تفسيرك الخاص هنا..."
            className="luxury-input w-full rounded-xl px-4 py-3 text-sm"
          />
        </div>

        {saveError && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700">
            {saveError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F8FBFF] border border-[#DCE5F2] px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className={isBalanced ? 'text-emerald-700' : 'text-rose-600'}>
              {isBalanced ? `✓ الساعة متوازنة (${sum}/${totalDuration} د)` : `○ اضبطي المجموع (${sum}/${totalDuration} د)`}
            </span>
            <span className={hasReason ? 'text-emerald-700' : 'text-[#526591]'}>
              {hasReason ? '✓ تفسير التعديل' : '○ تفسير التعديل'}
            </span>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className={`inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-2xl px-7 py-3 text-sm sm:text-base font-bold text-white shadow-lg transition ${
              !inputError && emergencyTriggered && isBalanced && hasReason
                ? 'bg-gradient-to-l from-[#2553EB] to-[#0D9488] shadow-[#2553EB]/25 hover:scale-[1.02]'
                : 'bg-[#64748B] hover:bg-[#475569]'
            } disabled:opacity-60`}
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>{saving ? 'جارٍ الحفظ...' : 'حفظ مخطط الزمن والانتقال لإدارة الصف'}</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>
      </SpotlightCard>
    </motion.div>
  );
};
