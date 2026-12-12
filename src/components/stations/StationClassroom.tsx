import { useDraftState } from '../../lib/workshopDraft';
import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { MessageSquare, Sparkles, RefreshCw, CheckCircle2, ArrowLeft } from 'lucide-react';
import { CLASSROOM_SCENARIO_OPTIONS } from '../../../shared/workshopContent';
import type { ClassroomStationData } from '../../../shared/types';
import { api } from '../../lib/api';
import { soundEngine } from '../../lib/sound';
import { burstCelebration } from '../../lib/confetti';
import { SpotlightCard } from '../SpotlightCard';

interface StationClassroomProps {
  initialData?: Partial<ClassroomStationData>;
  initialAiFeedback?: string;
  onSave: (data: ClassroomStationData, aiFeedback: string) => Promise<void>;
}

export const StationClassroom: React.FC<StationClassroomProps> = ({
  initialData,
  initialAiFeedback = '',
  onSave,
}) => {
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [data, setData] = useDraftState<ClassroomStationData>('data', {
    selectedOptionId: initialData?.selectedOptionId || '',
    spokenSentence: initialData?.spokenSentence || '',
    routineStep1: initialData?.routineStep1 || '',
    routineStep2: initialData?.routineStep2 || '',
    routineStep3: initialData?.routineStep3 || '',
    followUpCue: initialData?.followUpCue || '',
  });
  const [aiResult, setAiResult] = useState<{ feedback: string; suggestion: string } | null>(
    initialAiFeedback ? { feedback: initialAiFeedback, suggestion: '' } : null
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [autoAlignedNote, setAutoAlignedNote] = useState(false);

  const selectedOption = CLASSROOM_SCENARIO_OPTIONS.find((o) => o.id === data.selectedOptionId);
  const isCalm = selectedOption?.tone === 'positive';

  // Live Real-Time Classroom Soundwave Visualizer (Chaos Jagged Amber -> Smooth Harmonic Teal!)
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let phase = 0;

    const renderWave = () => {
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) animId = requestAnimationFrame(renderWave);
      phase += isCalm ? 0.04 : 0.11;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.beginPath();
      for (let x = 0; x <= w; x += 3) {
        const norm = x / w;
        const env = Math.sin(norm * Math.PI);
        const y = isCalm
          ? h / 2 + Math.sin(x * 0.025 + phase) * 10 * env
          : h / 2 +
            (Math.sin(x * 0.07 + phase) * 16 + Math.cos(x * 0.14 - phase * 1.4) * 9) * env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = isCalm ? '#2DD4BF' : '#F59E0B';
      ctx.lineWidth = isCalm ? 2.8 : 3.2;
      ctx.shadowBlur = 12;
      ctx.shadowColor = isCalm ? '#2DD4BF' : '#F59E0B';
      ctx.stroke();
    };
    renderWave();
    return () => cancelAnimationFrame(animId);
  }, [isCalm]);

  const handleAiRefine = async () => {
    if (!data.spokenSentence.trim()) return;
    soundEngine.playTick();
    setAiLoading(true);
    setActionError('');
    try {
      const res = await api.aiRefine({
        station: 'classroom',
        text: `${data.spokenSentence} | خطوات الروتين: ${data.routineStep1} - ${data.routineStep2} - ${data.routineStep3}`,
      });
      setAiResult(res);
      soundEngine.playSuccess();
    } catch (e: any) {
      setActionError(e?.message || 'تعذر الاتصال بالموجّه الذكي حاليًا، يمكنك حفظ عبارتك مباشرة.');
    } finally {
      setAiLoading(false);
    }
  };

  const hasOption = Boolean(data.selectedOptionId);
  const hasSentence = data.spokenSentence.trim().length >= 5;
  const hasSteps = data.routineStep1.trim().length >= 3 && data.routineStep2.trim().length >= 3 && data.routineStep3.trim().length >= 3;
  const canSave = hasOption && hasSentence && hasSteps;

  const applyQuickRoutinePreset = () => {
    soundEngine.playTick();
    setActionError('');
    const neededAlignment = data.selectedOptionId !== 'clear-routine';
    setData((d) => ({
      ...d,
      selectedOptionId: 'clear-routine',
      spokenSentence:
        '«عيونكن معي لـ١٠ ثوانٍ: القائدة تستلم الورقة، الكاتبة تجهز القلم، وعند إشارة الجرس نبدأ الحل بهدوء.»',
      routineStep1: 'إشارة توقف بصرية/صوتية واضحة',
      routineStep2: 'توزيع الأدوار على السبورة خلال ٣٠ ثانية',
      routineStep3: 'بدء المهمة عند إشارة الجرس',
    }));
    if (neededAlignment) {
      setAutoAlignedNote(true);
      soundEngine.playSuccess();
    }
  };

  const handleSave = async () => {
    if (!hasOption) {
      soundEngine.playAlert();
      setActionError('يرجى اختيار استجابتك للموقف الصفي أعلاه أولًا.');
      return;
    }
    if (!hasSentence || !hasSteps) {
      soundEngine.playAlert();
      setActionError('أكملي العبارة الهادئة وخطوات الروتين الثلاث (أو اضغطي «تعبئة روتين جاهز» للتعديل السريع).');
      return;
    }
    setSaving(true);
    setActionError('');
    try {
      await onSave(data, aiResult?.feedback || initialAiFeedback);
      soundEngine.playSuccess();
      burstCelebration();
    } catch (e: any) {
      setActionError(e?.message || 'تعذر حفظ الروتين، يرجى المحاولة مجددًا.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-4xl space-y-6">
      {/* Living Diorama + Real-Time Soundwave Visualizer */}
      <div className="studio-card overflow-hidden rounded-3xl">
        <div className="relative flex min-h-60 sm:min-h-72 w-full flex-col justify-between gap-5 overflow-hidden">
          <img
            src="/media/scene-classroom-chaos.jpg"
            aria-hidden={isCalm}
            alt="مشهد الصف أثناء الانتقال غير المنظم"
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
              isCalm ? 'opacity-0' : 'opacity-100'
            }`}
          />
          <img
            src="/media/scene-classroom-calm.jpg"
            aria-hidden={!isCalm}
            alt="مشهد الصف بعد الاستجابة الوقائية الهادئة"
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
              isCalm ? 'opacity-100 scale-[1.02]' : 'opacity-0'
            }`}
          />
          <div
            className="absolute inset-0"
            style={{
              background: 'linear-gradient(180deg, rgba(15, 29, 74, 0.20) 0%, rgba(15, 29, 74, 0.80) 100%)',
            }}
          />

          {/* Live Soundwave HUD Overlay */}
          <div className="relative mx-4 mt-4 flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md transition-colors duration-500 ${
                isCalm ? 'bg-teal-400/90 text-[#060B1E]' : 'bg-amber-400/90 text-[#060B1E]'
              }`}
            >
              {isCalm ? '✓ مشهد الصف: هدوء وانسجام ووضوح أدوار' : '⚡ مشهد الصف: لحظة انتقال وحديث جانبي'}
            </span>

            <div className="flex items-center gap-2 rounded-2xl border border-white/20 bg-[#060B1E]/75 px-3 py-1.5 backdrop-blur-md">
              <span className="text-[11px] font-bold text-sky-200">
                {isCalm ? 'محاكاة الهدوء' : 'محاكاة الضجيج'}
              </span>
              <canvas ref={waveCanvasRef} aria-hidden="true" width={130} height={36} className="h-9 w-[130px]" />
            </div>
          </div>

          <div className="relative px-4 pb-5 sm:px-6 sm:pb-6">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-300/35 bg-[#10234F]/65 px-3 py-1 text-xs font-bold text-teal-200 backdrop-blur-md">
              <MessageSquare className="h-3.5 w-3.5" />
              المحطة ٤ من ٤ • موقف صفي تفاعلي
            </span>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-white">اتخذي القرار الصفي</h2>
          </div>
        </div>

        <div className="p-6 space-y-4 bg-white">
          <p className="text-sm sm:text-base leading-relaxed text-[#4B5D8A] font-medium">
            طلبتِ من الطالبات الانتقال إلى العمل الجماعي، فارتفع الحديث الجانبي وتكررت الأسئلة حول الأدوار.
            اختاري استجابتكِ لتري أثرها المتوقع في الصف.
          </p>

          <div className="grid gap-3">
            {CLASSROOM_SCENARIO_OPTIONS.map((opt) => {
              const active = data.selectedOptionId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playTick();
                    if (opt.tone === 'positive') {
                      soundEngine.playSuccess();
                      burstCelebration();
                    }
                    setData((d) => ({ ...d, selectedOptionId: opt.id }));
                  }}
                  className={`rounded-2xl border p-4 text-right transition-all ${
                    active
                      ? 'border-[#2553EB] bg-[#EBF3FF] ring-2 ring-[#2553EB]/20'
                      : 'border-[#DCE5F2] bg-white hover:border-[#2553EB]/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm sm:text-base font-bold text-[#0F1D4A]">{opt.label}</span>
                    <span className="rounded-full border border-[#DCE5F2] bg-[#F8FBFF] px-2.5 py-0.5 text-[11px] font-bold text-[#2553EB]">
                      {opt.badge}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {selectedOption && (
            <motion.div
              key={selectedOption.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className={`rounded-2xl border p-4 text-sm ${
                selectedOption.tone === 'positive'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : selectedOption.tone === 'caution'
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-rose-200 bg-rose-50 text-rose-950'
              }`}
            >
              <p className="font-bold">{selectedOption.outcomeTitle}</p>
              <p className="mt-1 leading-relaxed">{selectedOption.outcomeBody}</p>
            </motion.div>
          )}
        </div>
      </div>

      {/* Spoken Intervention + 3-Step Preventive Routine + Bousla AI */}
      <SpotlightCard accent="cyan" enableTilt={false} className="rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#0F1D4A]">صوغي عبارتك الهادئة وروتينك الوقائي من ٣ خطوات</h3>
          <button
            type="button"
            onClick={applyQuickRoutinePreset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#0D9488]/35 bg-[#F0FDFA] px-3.5 py-1.5 text-xs font-bold text-[#0D9488] transition hover:bg-[#0D9488] hover:text-white"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>تعبئة روتين جاهز للتعديل</span>
          </button>
        </div>

        {autoAlignedNote && (
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>تم اعتماد البديل الوقائي المنظّم تلقائيًا لاتساق القرار مع خطوات الروتين</span>
          </div>
        )}

        <div>
          <label htmlFor="stationclassroom-data-spokensentence" className="block text-xs font-bold text-[#4B5D8A]">
            العبارة الهادئة التي ستقولينها فعلًا داخل الصف *
          </label>
          <textarea id="stationclassroom-data-spokensentence"
            rows={2}
            value={data.spokenSentence}
            onChange={(e) => setData((d) => ({ ...d, spokenSentence: e.target.value }))}
            placeholder="مثال: «عيونكن معي لـ١٠ ثوانٍ: القائدة تستلم الورقة، الكاتبة تجهز القلم، وعند إشارة الجرس نبدأ بهدوء.»"
            className="luxury-input mt-1.5 w-full rounded-xl px-4 py-3 text-sm"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="stationclassroom-data-routinestep1" className="block text-xs font-bold text-[#2553EB]">خطوة الروتين ١ *</label>
            <input id="stationclassroom-data-routinestep1"
              type="text"
              value={data.routineStep1}
              onChange={(e) => setData((d) => ({ ...d, routineStep1: e.target.value }))}
              placeholder="إشارة التوقف والانتباه"
              className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="stationclassroom-data-routinestep2" className="block text-xs font-bold text-[#0D9488]">خطوة الروتين ٢ *</label>
            <input id="stationclassroom-data-routinestep2"
              type="text"
              value={data.routineStep2}
              onChange={(e) => setData((d) => ({ ...d, routineStep2: e.target.value }))}
              placeholder="عرض الأدوار على السبورة"
              className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="stationclassroom-data-routinestep3" className="block text-xs font-bold text-indigo-600">خطوة الروتين ٣ *</label>
            <input id="stationclassroom-data-routinestep3"
              type="text"
              value={data.routineStep3}
              onChange={(e) => setData((d) => ({ ...d, routineStep3: e.target.value }))}
              placeholder="تجربة سريعة لـ٣٠ ثانية"
              className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        {/* Bousla AI Refine */}
        <div className="rounded-2xl border border-[#0D9488]/25 bg-gradient-to-l from-[#F0FDFA] to-[#EEF4FF] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0F1D4A]">
              <Sparkles className="h-4 w-4 text-[#0D9488]" />
              <span>الموجّه التربوي الذكي (بوصلة AI)</span>
            </div>
            <button
              type="button"
              disabled={aiLoading || !data.spokenSentence.trim()}
              onClick={handleAiRefine}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0F766E] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
              <span>{aiLoading ? 'جارٍ الصياغة...' : '✨ حسّن عبارتي بذكاء'}</span>
            </button>
          </div>
          {aiResult && (
            <div className="mt-3 space-y-2 text-sm">
              <p className="text-[#134E4A] font-medium">{aiResult.feedback}</p>
              {aiResult.suggestion && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE5F2] bg-white p-3">
                  <p className="font-bold text-[#0F1D4A] flex-1">{aiResult.suggestion}</p>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playTick();
                      setData((d) => ({ ...d, spokenSentence: aiResult.suggestion }));
                    }}
                    className="shrink-0 rounded-lg bg-[#2553EB] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1D44C8]"
                  >
                    اعتماد العبارة
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {actionError && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700">
            {actionError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F8FBFF] border border-[#DCE5F2] px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className={hasOption ? 'text-emerald-700' : 'text-[#526591]'}>
              {hasOption ? '✓' : '○'} اختيار الاستجابة
            </span>
            <span className={hasSentence ? 'text-emerald-700' : 'text-[#526591]'}>
              {hasSentence ? '✓' : '○'} العبارة الهادئة
            </span>
            <span className={hasSteps ? 'text-emerald-700' : 'text-[#526591]'}>
              {hasSteps ? '✓' : '○'} خطوات الروتين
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
            <span>{saving ? 'جارٍ الحفظ...' : 'حفظ الروتين والانتقال للقياس البعدي'}</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>
      </SpotlightCard>
    </motion.div>
  );
};
