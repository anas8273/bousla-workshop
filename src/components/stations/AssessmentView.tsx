import { useDraftState } from '../../lib/workshopDraft';
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Sparkles, ArrowLeft, HelpCircle } from 'lucide-react';
import type { AssessmentQuestion } from '../../../shared/workshopContent';
import type { AssessmentRecord } from '../../../shared/types';
import { soundEngine } from '../../lib/sound';
import { burstCelebration } from '../../lib/confetti';

interface AssessmentViewProps {
  type: 'pre' | 'post';
  questions: AssessmentQuestion[];
  existingAttempt?: AssessmentRecord;
  showExplanations: boolean;
  onSubmit: (answers: Record<string, string>) => Promise<void>;
  onContinue: () => void;
}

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
  onSubmit,
  onContinue,
}) => {
  const [draftAnswers, setAnswers] = useDraftState<Record<string, string>>('answers', () =>
    safeParseAnswers(existingAttempt?.answers_json)
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {

    setError('');
  }, [type, existingAttempt?.id, existingAttempt?.answers_json]);

  const answers = existingAttempt ? safeParseAnswers(existingAttempt.answers_json) : draftAnswers;
  const isLocked = Boolean(existingAttempt);
  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;
  const remaining = questions.length - answeredCount;

  const handleSelect = (qId: string, key: string) => {
    if (isLocked) return;
    soundEngine.playTick();
    setAnswers((prev) => ({ ...prev, [qId]: key }));
    setError('');
  };

  const handleSubmit = async () => {
    if (remaining > 0) {
      soundEngine.playAlert();
      setError(`يرجى الإجابة عن جميع الأسئلة الأربعة أولًا (تبقّى ${remaining}).`);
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
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-3xl space-y-6">
      {/* Visual Scenic Header */}
      <div className="studio-card overflow-hidden rounded-3xl">
        <div className="relative flex w-full items-end min-h-40 sm:min-h-48">
          <img
            src={type === 'pre' ? '/media/scene-goal.jpg' : '/media/scene-classroom-calm.jpg'}
            alt={type === 'pre' ? 'القياس القبلي' : 'القياس البعدي'}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F1D4A]/90 via-[#0F1D4A]/65 to-[#0F1D4A]/35" />
          <div className="relative w-full flex flex-wrap items-end justify-between gap-3 p-4 sm:p-6 text-white">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#10234F]/70 px-3 py-1 text-xs font-bold backdrop-blur-md">
                <HelpCircle className="h-3.5 w-3.5" />
                {type === 'pre' ? 'القياس القبلي — ٣ دقائق' : 'القياس البعدي — ٣ دقائق'}
              </span>
              <h2 className="mt-1.5 text-xl sm:text-2xl font-bold">
                {type === 'pre' ? 'نقطة البداية قبل الرحلة' : 'تأكيد الأثر بعد التطبيق'}
              </h2>
            </div>
            <div className="flex items-center gap-2 rounded-2xl bg-white/95 px-3 py-1.5 text-center sm:block sm:px-4 sm:py-2 text-[#0F1D4A] shadow-md">
              <span className="block text-[11px] font-bold text-[#526591]">المُجاب عليه</span>
              <span className="text-base font-bold text-[#2553EB]">
                {answeredCount} من {questions.length}
              </span>
            </div>
          </div>
        </div>

        <div className="p-5 flex items-center gap-3 bg-white">
          <img src="/media/guide-maram.jpg" alt="أ. مرام" className="h-10 w-10 rounded-full border border-[#DCE5F2] object-cover shrink-0" />
          <p className="text-xs sm:text-sm text-[#4B5D8A] font-medium">
            {type === 'pre'
              ? '٤ مواقف صفية قصيرة تحدد نقطة البداية بصدق — لا تُستخدم للترتيب العلني أو كشرط للشهادة.'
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
            <button
              type="button"
              onClick={onContinue}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2553EB] px-5 py-2.5 text-sm font-bold text-white shadow-md hover:bg-[#1D44C8]"
            >
              <span>{type === 'pre' ? 'انتقلي إلى المحطة الأولى' : 'إلى بوصلة حصتي'}</span>
              <ArrowLeft className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Questions */}
      <div className="space-y-5">
        {questions.map((q, index) => {
          const selected = answers[q.id];
          return (
            <div key={q.id} className="studio-card rounded-3xl p-6">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#2553EB] text-white">
                  {index + 1}
                </span>
                <span className="rounded-full bg-[#EBF3FF] px-3 py-1 text-[#2553EB]">{q.axisLabel}</span>
                <span className="text-[#526591]">{q.skillLabel}</span>
              </div>

              <p className="mt-3 text-base sm:text-lg font-bold leading-relaxed text-[#0F1D4A]">{q.prompt}</p>

              {q.tableData && (
                <div className="mt-4 overflow-x-auto rounded-2xl border border-[#DCE5F2]">
                  <table className="w-full min-w-[520px] text-center text-xs sm:text-sm">
                    <thead className="bg-[#F0F6FF] text-[#0F1D4A]">
                      <tr>
                        {q.tableData.headers.map((h) => (
                          <th key={h} className="px-3 py-2.5 font-bold">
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
