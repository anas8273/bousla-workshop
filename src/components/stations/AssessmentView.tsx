import { useDraftState } from '../../lib/workshopDraft';
import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Sparkles, ArrowLeft, HelpCircle, Lock } from 'lucide-react';
import type { AssessmentQuestion } from '../../../shared/workshopContent';
import type { AssessmentRecord } from '../../../shared/types';
import { soundEngine } from '../../lib/sound';
import { burstCelebration } from '../../lib/confetti';

interface AssessmentViewProps {
  type: 'pre' | 'post';
  questions: AssessmentQuestion[];
  existingAttempt?: AssessmentRecord;
  showExplanations: boolean;
  nextStageLocked?: boolean;
  onSubmit: (answers: Record<string, string>) => Promise<void>;
  onContinue: () => void;
}

const ARABIC_ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];

function safeParseAnswers(json?: string): Record<string, string> {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export const AssessmentView: React.FC<AssessmentViewProps> = ({
  type,
  questions,
  existingAttempt,
  showExplanations,
  nextStageLocked = false,
  onSubmit,
  onContinue,
}) => {
  const [draftAnswers, setAnswers] = useDraftState<Record<string, string>>('answers', () =>
    safeParseAnswers(existingAttempt?.answers_json)
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [missingIds, setMissingIds] = useState<string[]>([]);
  const questionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    setError('');
    setMissingIds([]);
  }, [type, existingAttempt?.id, existingAttempt?.answers_json]);

  const answers = existingAttempt ? safeParseAnswers(existingAttempt.answers_json) : draftAnswers;
  const isLocked = Boolean(existingAttempt);
  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;
  const remaining = questions.length - answeredCount;

  const handleSelect = (qId: string, key: string) => {
    if (isLocked) return;
    soundEngine.playTick();
    setAnswers((prev) => ({ ...prev, [qId]: key }));
    setMissingIds((prev) => prev.filter((id) => id !== qId));
    setError('');
  };

  const handleSubmit = async () => {
    const unanswered = questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => !answers[q.id]);

    if (unanswered.length > 0) {
      soundEngine.playAlert();
      const ids = unanswered.map(({ q }) => q.id);
      setMissingIds(ids);
      const labels = unanswered.map(({ idx }) => ARABIC_ORDINALS[idx] || `${idx + 1}`);
      if (labels.length === 1) {
        setError(`بقي السؤال ${labels[0]} دون إجابة — يرجى اختيار إجابتك أولًا.`);
      } else {
        setError(`بقيت الأسئلة: ${labels.join('، ')} دون إجابة.`);
      }
      const firstEl = questionRefs.current[ids[0]];
      if (firstEl) {
        firstEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        firstEl.focus({ preventScroll: true });
      }
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSubmit(answers);
      soundEngine.playSuccess();
      burstCelebration();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e: any) {
      setError(e?.message || 'تعذر إرسال القياس، يرجى المحاولة مجددًا.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-3xl space-y-4 sm:space-y-6">
      {/* Focused Assessment Header (Compact on mobile so Q1 + first option sit above the 640px fold!) */}
      <div className="studio-card overflow-hidden rounded-2xl sm:rounded-3xl">
        {/* Desktop Scenic Banner */}
        <div className="relative hidden sm:block sm:h-40 w-full">
          <img
            src={type === 'pre' ? '/media/scene-goal.jpg' : '/media/scene-classroom-calm.jpg'}
            alt={type === 'pre' ? 'القياس القبلي' : 'القياس البعدي'}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F1D4A]/90 via-[#0F1D4A]/45 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-5 text-white">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-bold backdrop-blur-md">
                <HelpCircle className="h-3.5 w-3.5" />
                {type === 'pre' ? 'القياس القبلي — ٣ دقائق' : 'القياس البعدي — ٣ دقائق'}
              </span>
              <h2 className="mt-1.5 text-2xl font-bold">
                {type === 'pre' ? 'نقطة البداية قبل الرحلة' : 'تأكيد الأثر بعد التطبيق'}
              </h2>
            </div>
            <div className="rounded-2xl bg-white/95 px-4 py-2 text-center text-[#0F1D4A] shadow-md">
              <span className="block text-[11px] font-bold text-[#526591]">المُجاب عليه</span>
              <span className="text-base font-bold text-[#2553EB]">
                {answeredCount} من {questions.length}
              </span>
            </div>
          </div>
        </div>

        {/* Mobile Compact Header (< sm) */}
        <div className="flex items-center justify-between gap-2 bg-gradient-to-l from-[#0B1636] to-[#1D4ED8] px-3.5 py-2.5 text-white sm:hidden">
          <div className="min-w-0">
            <span className="block text-[10px] font-bold text-amber-200">
              {type === 'pre' ? 'القياس القبلي — ٣ دقائق' : 'القياس البعدي — ٣ دقائق'}
            </span>
            <h2 className="truncate text-base font-extrabold">
              {type === 'pre' ? 'نقطة البداية قبل الرحلة' : 'تأكيد الأثر بعد التطبيق'}
            </h2>
          </div>
          <div className="shrink-0 rounded-xl bg-white/95 px-2.5 py-1 text-center text-[#0F1D4A]">
            <span className="text-xs font-extrabold text-[#2553EB]">
              {answeredCount}/{questions.length}
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2 sm:p-4 flex items-center gap-3 bg-white">
          <img
            src="/media/guide-maram-480.webp"
            alt="أ. مرام"
            className="hidden sm:block h-10 w-10 rounded-full border border-[#DCE5F2] object-cover shrink-0"
          />
          <p className="text-[11px] sm:text-sm text-[#4B5D8A] font-medium leading-snug">
            {type === 'pre'
              ? '٤ مواقف قصيرة تحدد نقطة البداية بصدق — درجتك لا تؤثر على الشهادة، والشروح تظهر بعد البعدي.'
              : '٤ مواقف موازية تقيس تطور قراراتك بعد التطبيق العملي، وتظهر بعدها شروح الإجابات كاملة.'}
          </p>
        </div>

        {isLocked && existingAttempt && (
          <div className="mx-5 mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
              <div>
                <p className="font-bold text-emerald-950">
                  {type === 'pre' ? 'تم حفظ قياسك القبلي بنجاح' : 'تم حفظ قياسك البعدي بنجاح'}
                  {existingAttempt.is_late ? ' (وُسِم كقياس متأخر)' : ''}
                </p>
                <p className="text-sm text-emerald-800">
                  مؤشرك:{' '}
                  <strong>
                    {existingAttempt.score} من {existingAttempt.max_score}
                  </strong>{' '}
                  ({existingAttempt.max_score > 0 ? Math.round((existingAttempt.score / existingAttempt.max_score) * 100) : 0}٪)
                </p>
              </div>
            </div>
            {nextStageLocked ? (
              <span
                role="status"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs sm:text-sm font-bold text-amber-900"
              >
                <Lock className="h-4 w-4 shrink-0 text-amber-600" />
                <span>تم حفظ قياسك — بانتظار المدرّبة لفتح المحطة التالية</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={onContinue}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2553EB] px-5 py-2.5 text-sm font-bold text-white shadow-md hover:bg-[#1D44C8]"
              >
                <span>{type === 'pre' ? 'انتقلي إلى المحطة الأولى' : 'إلى بوصلة حصتي'}</span>
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Questions */}
      <div className="space-y-4 sm:space-y-5">
        {questions.map((q, index) => {
          const selected = answers[q.id];
          const isMissing = missingIds.includes(q.id);
          return (
            <div
              key={q.id}
              ref={(el) => {
                questionRefs.current[q.id] = el;
              }}
              tabIndex={-1}
              className={`studio-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 transition-all focus:outline-none ${
                isMissing ? 'border-rose-400 ring-2 ring-rose-300/70' : ''
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs font-bold">
                <span className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-[#2553EB] text-white">
                  {index + 1}
                </span>
                <span className="rounded-full bg-[#EBF3FF] px-2.5 py-0.5 sm:px-3 sm:py-1 text-[#2553EB]">{q.axisLabel}</span>
                <span className="text-[#526591]">{q.skillLabel}</span>
              </div>

              <p className="mt-2.5 sm:mt-3 text-sm sm:text-lg font-bold leading-relaxed text-[#0F1D4A]">{q.prompt}</p>

              {q.tableData && (
                <>
                  {/* Mobile Stacked Plan Cards (ZERO horizontal scroll on 320px–767px!) */}
                  <div className="mt-3 grid gap-2.5 md:hidden" data-testid="time-plans-mobile-cards">
                    {q.tableData.rows.map((row, rIdx) => (
                      <div
                        key={rIdx}
                        className="rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between border-b border-[#E6EFFC] pb-1.5">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#2553EB]">
                            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#2553EB] text-white">
                              {row[0]}
                            </span>
                            <span>التوزيع ({row[0]})</span>
                          </span>
                          <span className="rounded-full bg-white border border-[#DCE5F2] px-2 py-0.5 text-[11px] font-bold text-[#0D9488]">
                            المجموع: ٤٥ د
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          {q.tableData!.headers.slice(1).map((header, hIdx) => (
                            <div
                              key={header}
                              className="flex items-center justify-between rounded-lg bg-white px-2 py-1 border border-[#E6EFFC]"
                            >
                              <span className="text-[#526591] font-semibold">{header}</span>
                              <strong className="text-[#0F1D4A] font-extrabold">{row[hIdx + 1]} د</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Semantic Table (>= md) */}
                  <div className="mt-4 hidden md:block overflow-x-auto rounded-2xl border border-[#DCE5F2]">
                    <table className="w-full text-center text-xs sm:text-sm">
                      <thead className="bg-[#F0F6FF] text-[#0F1D4A]">
                        <tr>
                          {q.tableData.headers.map((h) => (
                            <th key={h} scope="col" className="px-3 py-2.5 font-bold">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6EFFC] bg-white">
                        {q.tableData.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-[#F8FBFF]">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className={`px-3 py-2 ${cIdx === 0 ? 'font-bold text-[#2553EB]' : ''}`}>
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <div className="mt-4 grid gap-2.5">
                {q.options.map((opt) => {
                  const isChosen = selected === opt.key;
                  const isCorrect = opt.key === q.correctKey;
                  let styleCls = 'border-[#DCE5F2] bg-white text-[#0F1D4A] hover:border-[#2553EB]/50 hover:bg-[#F8FBFF]';
                  if (showExplanations && isLocked) {
                    if (isCorrect) styleCls = 'border-emerald-500 bg-emerald-50 text-emerald-950';
                    else if (isChosen) styleCls = 'border-rose-400 bg-rose-50 text-rose-950';
                  } else if (isChosen) {
                    styleCls = 'border-[#2553EB] bg-[#EBF3FF] ring-2 ring-[#2553EB]/20';
                  }

                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={isLocked || submitting}
                      aria-pressed={isChosen}
                      onClick={() => handleSelect(q.id, opt.key)}
                      className={`flex min-h-[48px] w-full items-start gap-3 rounded-2xl border p-3.5 text-right transition-all ${styleCls}`}
                    >
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${
                          isChosen ? 'bg-[#2553EB] text-white' : 'bg-[#EEF4FF] text-[#0F1D4A]'
                        }`}
                      >
                        {opt.key}
                      </span>
                      <span className="text-sm sm:text-base leading-relaxed font-medium">{opt.text}</span>
                    </button>
                  );
                })}
              </div>

              {showExplanations && isLocked && (
                <div className="mt-4 rounded-2xl border border-[#0D9488]/30 bg-[#F0FDFA] p-4 text-sm text-[#134E4A]">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#0D9488]">
                    <Sparkles className="h-4 w-4" />
                    تفسير الإجابة الصحيحة ({q.correctKey}):
                  </span>
                  <p className="mt-1 leading-relaxed">{q.explanation}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!isLocked && (
        <div className="studio-card rounded-3xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
          {error ? (
            <div className="flex items-center gap-2 text-sm font-bold text-rose-600">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : (
            <p className="text-sm font-medium text-[#526591]">
              {remaining === 0 ? 'أجبتِ عن الأسئلة الأربعة — يمكنك التسليم الآن.' : `متبقّي ${remaining} أسئلة للإكمال.`}
            </p>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#2553EB] to-[#0D9488] px-8 py-3 text-base font-bold text-white shadow-lg shadow-[#2553EB]/25 transition hover:scale-[1.02] disabled:opacity-60"
          >
            <span>{submitting ? 'جارٍ التسليم...' : type === 'pre' ? 'تسليم القياس القبلي' : 'تسليم القياس البعدي'}</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>
      )}
    </motion.div>
  );
};
