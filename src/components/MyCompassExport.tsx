import { useDraftState } from '../lib/workshopDraft';
import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Printer, Sparkles, CheckCircle2, ArrowLeft, CalendarCheck, RefreshCw } from 'lucide-react';
import type {
  ClassroomStationData,
  GoalStationData,
  ParticipantBundle,
  PriorityStationData,
  TimeStationData,
  WeekPlanData,
  WorkshopStage,
} from '../../shared/types';
import { getWeekPlanError } from '../../shared/stationRules';
import { api } from '../lib/api';
import { soundEngine } from '../lib/sound';

interface MyCompassExportProps {
  bundle: ParticipantBundle;
  onSaveWeekPlan: (data: WeekPlanData) => Promise<void>;
  onSubmitFollowup: (payload: {
    applicationsCount: number;
    observation: string;
    barrier: string;
    nextAdjustment: string;
  }) => Promise<void>;
  onGoToCertificate: () => void;
  onNavigateStage?: (stage: WorkshopStage) => void;
}

function safeParse<T>(json?: string): Partial<T> {
  if (!json) return {};
  try {
    return JSON.parse(json) as Partial<T>;
  } catch {
    return {};
  }
}

export const MyCompassExport: React.FC<MyCompassExportProps> = ({
  bundle,
  onSaveWeekPlan,
  onSubmitFollowup,
  onGoToCertificate,
  onNavigateStage,
}) => {
  const goal = safeParse<GoalStationData>(bundle.products.goal?.data_json);
  const priority = safeParse<PriorityStationData>(bundle.products.priority?.data_json);
  const time = safeParse<TimeStationData>(bundle.products.time?.data_json);
  const classroom = safeParse<ClassroomStationData>(bundle.products.classroom?.data_json);
  const existingWeek = safeParse<WeekPlanData>(bundle.products.week_plan?.data_json);

  const coreStations: { key: WorkshopStage; title: string; saved: boolean }[] = [
    { key: 'goal', title: 'المحطة ١: حددي الوجهة', saved: bundle.products.goal?.status === 'saved' },
    { key: 'priority', title: 'المحطة ٢: اختاري الأولويات', saved: bundle.products.priority?.status === 'saved' },
    { key: 'time', title: 'المحطة ٣: صمّمي زمن الحصة', saved: bundle.products.time?.status === 'saved' },
    { key: 'classroom', title: 'المحطة ٤: اتخذي القرار الصفي', saved: bundle.products.classroom?.status === 'saved' },
  ];
  const savedStationsCount = coreStations.filter((s) => s.saved).length;
  const missingStations = coreStations.filter((s) => !s.saved);
  const createdMs = bundle.participant.created_at ? new Date(bundle.participant.created_at).getTime() : Date.now();
  const isSameDayEarlyFollowup = Date.now() - createdMs < 24 * 60 * 60 * 1000;

  const [weekPlan, setWeekPlan] = useDraftState<WeekPlanData>('weekPlan', {
    practice: existingWeek.practice || '',
    scheduleAndCount: existingWeek.scheduleAndCount || '',
    indicator: existingWeek.indicator || '',
    baselineNote: existingWeek.baselineNote || '',
    aiRecommendation: existingWeek.aiRecommendation || '',
  });
  const savedWeekMatches = Boolean(existingWeek.practice) &&
    (['practice', 'scheduleAndCount', 'indicator', 'aiRecommendation'] as const)
      .every(key => (weekPlan[key] ?? '') === (existingWeek[key] ?? ''));
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingFollowup, setSavingFollowup] = useState(false);
  const [actionError, setActionError] = useState('');
  const [showFollowup, setShowFollowup] = useState(false);
  const previousFollowup = bundle.followup ?? bundle.followupDraft;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const followupDay = bundle.followupAvailableOn?.slice(0,10);
  const followupWait = !existingWeek.practice ? 'احفظي خطة الأسبوع أولًا لتحديد موعد المتابعة.'
    : !bundle.school.is_demo && followupDay && today < followupDay ? 'تُفتح المتابعة يوم ' + followupDay + ' بتوقيت الرياض.' : '';
  const [followup, setFollowup] = useState({
    applicationsCount: previousFollowup?.applications_count ?? 0,
    observation: previousFollowup?.observation || '',
    barrier: previousFollowup?.barrier || '',
    nextAdjustment: previousFollowup?.next_adjustment || '',
  });
  const [followupSaved, setFollowupSaved] = useState(Boolean(bundle.followup));

  const handleGenerateAiRec = async () => {
    setAiLoading(true);
    setActionError('');
    soundEngine.playTick();
    try {
      const res = await api.aiPlanSummary({
        teacherName: bundle.participant.display_name,
        lessonTopic: goal.subjectOrTopic || bundle.participant.lesson_topic,
        goal: goal.goalStatement,
        priority: priority.justification,
        timeReason: time.adjustmentReason,
        routine: [classroom.routineStep1, classroom.routineStep2, classroom.routineStep3].filter(Boolean).join(' ← '),
        weekPractice: weekPlan.practice,
      });
      setWeekPlan((w) => ({ ...w, aiRecommendation: res.recommendation }));
      soundEngine.playSuccess();
    } catch (e: any) {
      setActionError(e?.message || 'تعذر توليد التوصية حاليًا، يمكنك حفظ خطتك مباشرة.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSave = async () => {
    const issue = getWeekPlanError(weekPlan);
    if (issue) { setActionError(issue); return; }
    setSaving(true);
    setActionError('');
    try {
      await onSaveWeekPlan(weekPlan);
      soundEngine.playSuccess();
      onGoToCertificate();
    } catch (e: any) {
      setActionError(e?.message || 'تعذر حفظ الخطة الأسبوعية، يرجى المحاولة مجددًا.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFollowup = async () => {
    if (!Number.isInteger(followup.applicationsCount) || followup.applicationsCount < 0 || followup.applicationsCount > 30 || (!followup.observation.trim() && (followup.applicationsCount > 0 || !followup.barrier.trim()))) {
      setActionError('أدخلي عددًا من ٠ إلى ٣٠. دوّني ما لاحظتِه عند التطبيق أو العائق إن كان العدد صفرًا.');
      return;
    }
    setSavingFollowup(true);
    setActionError('');
    try {
      await onSubmitFollowup(followup);
      setFollowupSaved(true);
      soundEngine.playSuccess();
    } catch (e: any) {
      setActionError(e?.message || 'تعذر حفظ متابعة الأسبوع، يرجى المحاولة مجددًا.');
    } finally {
      setSavingFollowup(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="no-print studio-card rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF3FF] px-3 py-1 text-xs font-bold text-[#2553EB]">
            المخرج العملي الشخصي • ٤ دقائق
          </span>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-[#0F1D4A]">ملف «بوصلة حصتي» وخطة الأسبوع</h2>
          <p className="mt-1 text-sm text-[#526591]">
            {savedStationsCount === 4
              ? 'محفوظ ٤ من ٤ محطات ✓ — تجمّعت مخرجاتك كاملة وجاهزة للطباعة PDF بعد حفظ التزام الأسبوع.'
              : `محفوظ ${savedStationsCount} من ٤ محطات — أكملي المحطات المتبقية لتكتمل خطتك بالكامل.`}
          </p>
          {missingStations.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs font-bold text-amber-950">
              <span>غير محفوظ بعد: {missingStations.map((m) => m.title).join(' • ')}</span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playTick();
                  if (onNavigateStage) {
                    onNavigateStage(missingStations[0].key);
                  } else {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-white hover:bg-amber-700 transition"
              >
                أقرب محطة غير محفوظة: {missingStations[0].title}
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          disabled={!savedWeekMatches}
          onClick={() => window.print()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-[#2553EB] bg-white px-5 py-2.5 text-sm font-bold text-[#2553EB] transition hover:bg-[#2553EB] hover:text-white disabled:opacity-45"
        >
          <Printer className="h-4 w-4" />
          <span>طباعة / تنزيل PDF</span>
        </button>
      </div>

      {/* Printable «بوصلة حصتي» Sheet */}
      <div className="print-sheet studio-card rounded-3xl p-6 sm:p-8 space-y-6 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE5F2] pb-5">
          <div>
            <p className="text-xs font-bold text-[#0D9488]">{bundle.school.workshop_title}</p>
            <h3 className="mt-1 text-2xl font-bold text-[#0F1D4A]">
              بوصلة حصتي — {goal.subjectOrTopic || bundle.participant.lesson_topic || 'خطة الدرس التطبيقي'}
            </h3>
            <p className="mt-1 text-sm text-[#526591]">
              المعلمة: <strong className="text-[#0F1D4A]">{bundle.participant.display_name}</strong> •{' '}
              {bundle.school.school_name}
              {goal.gradeLevel ? ` • الصف: ${goal.gradeLevel}` : ''}
            </p>
          </div>
          <div className="rounded-2xl bg-[#F4F8FF] px-4 py-2 text-xs font-bold text-[#2553EB] border border-[#DCE5F2]">
            خطة تطبيقية موجزة
          </div>
        </div>

        {/* Auto-assembled 4 pillars */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] p-4">
            <h4 className="text-xs font-bold text-[#2553EB]">١. الوجهة (الهدف ودليل التحقق)</h4>
            <p className="mt-2 text-sm font-semibold text-[#0F1D4A]">
              {goal.goalStatement || 'لم يُكتب هدف في المحطة ١ بعد.'}
            </p>
            {goal.evidenceTask && (
              <p className="mt-1.5 text-xs text-[#526591]">
                <strong>دليل التحقق:</strong> {goal.evidenceTask}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[#DCE5F2] bg-[#F0FDFA]/60 p-4">
            <h4 className="text-xs font-bold text-[#0D9488]">٢. قرار الأولوية</h4>
            <p className="mt-2 text-sm font-semibold text-[#0F1D4A]">
              {priority.keptTask || 'لم تُحفظ الأولويات في المحطة ٢ بعد.'}
            </p>
            {priority.deferredTask && <p className="mt-1.5 text-xs text-[#526591]"><strong>ما أختصره أو أؤجّله:</strong> {priority.deferredTask}</p>}
            {priority.justification && (
              <p className="mt-1.5 text-xs text-[#526591]">
                <strong>التبرير:</strong> {priority.justification}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] p-4">
            <h4 className="text-xs font-bold text-[#2553EB]">٣. مخطط زمن الحصة ({time.totalDuration || 45} دقيقة)</h4>
            {time.adjustedSegments?.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {time.adjustedSegments
                  .filter((s) => s.minutes > 0)
                  .map((s) => (
                    <span
                      key={s.id}
                      className="rounded-lg bg-white border border-[#DCE5F2] px-2 py-1 text-xs font-semibold text-[#0F1D4A]"
                    >
                      {s.label}: {s.minutes}د
                    </span>
                  ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-[#526591]">لم يُحفظ مخطط الزمن في المحطة ٣ بعد.</p>
            )}
            {time.adjustmentReason && (
              <p className="mt-2 text-xs text-[#526591]">
                <strong>قرار المرونة:</strong> {time.adjustmentReason}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[#DCE5F2] bg-[#F0FDFA]/60 p-4">
            <h4 className="text-xs font-bold text-[#0D9488]">٤. الاستجابة الصفية والروتين الوقائي</h4>
            <p className="mt-2 text-sm font-semibold text-[#0F1D4A]">
              {classroom.spokenSentence || 'لم تُحفظ عبارة التدخل في المحطة ٤ بعد.'}
            </p>
            {(classroom.routineStep1 || classroom.routineStep2) && (
              <p className="mt-1.5 text-xs text-[#526591]">
                <strong>الروتين:</strong>{' '}
                {[classroom.routineStep1, classroom.routineStep2, classroom.routineStep3].filter(Boolean).join(' ← ')}
              </p>
            )}
          </div>
        </div>

        {/* AI Personalized Recommendation */}
        <div className={`rounded-2xl border border-[#2553EB]/20 bg-gradient-to-l from-[#EEF4FF] to-[#F0FDFA] p-5 ${weekPlan.aiRecommendation ? '' : 'no-print'}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0F1D4A]">
              <Sparkles className="h-4 w-4 text-[#2553EB]" />
              <span>توصية «بوصلة AI» المخصصة لدرسك القادم</span>
            </div>
            <button
              type="button"
              disabled={aiLoading}
              onClick={handleGenerateAiRec}
              className="no-print inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#2553EB] border border-[#2553EB]/25 shadow-xs hover:bg-[#2553EB] hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
              <span>{aiLoading ? 'جارٍ التوليد...' : '✨ ولّدي توصية مخصصة'}</span>
            </button>
          </div>
          {weekPlan.aiRecommendation ? (
            <p className="mt-2.5 text-sm leading-relaxed text-[#0F1D4A]">{weekPlan.aiRecommendation}</p>
          ) : (
            <p className="mt-2 text-xs text-[#526591]">
              اضغطي الزر أعلاه للحصول على توصية تربوية مخصصة تجمع مخرجاتك الأربع وتُطبع داخل ملفك PDF.
            </p>
          )}
        </div>

        {/* 3 Short Weekly Application Fields */}
        <div className="hidden print:block space-y-2">
          <h4 className="font-bold">التزامي التطبيقي للأسبوع القادم</h4>
          <p>الممارسة: {existingWeek.practice || 'لم تُحفظ بعد'}</p>
          <p>موعد التجريب: {existingWeek.scheduleAndCount || 'لم يُحفظ بعد'}</p>
          <p>مؤشر الملاحظة: {existingWeek.indicator || 'لم يُحفظ بعد'}</p>
          {followupDay && <p>موعد متابعة التطبيق: <bdi>{followupDay}</bdi></p>}
        </div>
        <div className="no-print space-y-3 border-t border-[#DCE5F2] pt-5">
          <h4 className="text-base font-bold text-[#0F1D4A]">التزامي التطبيقي للأسبوع القادم (٣ حقول مختصرة)</h4>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="mycompassexport-weekplan-practice" className="block text-xs font-bold text-[#526591]">في حصتي القادمة سأجرّب... *</label>
              <input id="mycompassexport-weekplan-practice"
                type="text"
                value={weekPlan.practice}
                onChange={(e) => setWeekPlan((w) => ({ ...w, practice: e.target.value }))}
                placeholder="مثال: روتين توزيع الأدوار في ٣ خطوات"
                className="mt-1 w-full rounded-xl border border-[#DCE5F2] bg-white px-3.5 py-2.5 text-sm focus:border-[#2553EB] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="mycompassexport-weekplan-scheduleandcount" className="block text-xs font-bold text-[#526591]">موعد وفرص التجريب *</label>
              <input id="mycompassexport-weekplan-scheduleandcount"
                type="text"
                value={weekPlan.scheduleAndCount}
                onChange={(e) => setWeekPlan((w) => ({ ...w, scheduleAndCount: e.target.value }))}
                placeholder="مثال: ٣ حصص خلال الأسبوع القادم"
                className="mt-1 w-full rounded-xl border border-[#DCE5F2] bg-white px-3.5 py-2.5 text-sm focus:border-[#2553EB] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="mycompassexport-weekplan-indicator" className="block text-xs font-bold text-[#526591]">مؤشر الملاحظة وطريقة تسجيله *</label>
              <input id="mycompassexport-weekplan-indicator"
                type="text"
                value={weekPlan.indicator}
                onChange={(e) => setWeekPlan((w) => ({ ...w, indicator: e.target.value }))}
                placeholder="مثال: تدوين زمن الانتقال من الإشارة للبدء"
                className="mt-1 w-full rounded-xl border border-[#DCE5F2] bg-white px-3.5 py-2.5 text-sm focus:border-[#2553EB] focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="no-print rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
          {actionError}
        </div>
      )}

      {/* Actions */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setShowFollowup((v) => !v)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-[#DCE5F2] bg-white px-5 py-2.5 text-sm font-bold text-[#0F1D4A] hover:border-[#0D9488] hover:text-[#0D9488]"
        >
          <CalendarCheck className="h-4 w-4" />
          <span>{showFollowup ? 'إخفاء نموذج المتابعة بعد أسبوع' : 'نموذج المتابعة بعد أسبوع (لاحقًا)'}</span>
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#2553EB] px-7 py-3 text-base font-bold text-white shadow-lg shadow-[#2553EB]/25 transition hover:bg-[#1D44C8] disabled:opacity-50"
        >
          <CheckCircle2 className="h-5 w-5" />
          <span>{saving ? 'جارٍ الحفظ...' : 'حفظ الخطة والانتقال لشهادة الحضور'}</span>
          <ArrowLeft className="h-4 w-4" />
        </button>
      </div>

      {/* Optional 1-Week Follow-Up Card */}
      {showFollowup && (
        <div className="no-print studio-card rounded-3xl p-6 space-y-4">
          <h3 className="text-base font-bold text-[#0F1D4A]">متابعة التطبيق بعد أسبوع</h3>
          <p className="text-sm text-[#4B5D8A]">{followupWait || 'دوّني ما لاحظتِه دون إدخال أسماء الطالبات.'}</p>
          {bundle.followupDraft && !bundle.followup && <p className="text-xs text-amber-800">هذه مسودة من إدخال سابق. راجعيها بعد التطبيق ثم احفظي المتابعة.</p>}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="mycompassexport-followup-applicationscount" className="block text-xs font-bold text-[#526591]">عدد مرات التطبيق الفعلي</label>
              <input id="mycompassexport-followup-applicationscount"
                type="number"
                min={0}
                max={30}
                value={followup.applicationsCount}
                onChange={(e) => { setFollowupSaved(false); setFollowup((f) => ({ ...f, applicationsCount: Number(e.target.value) })); }}
                className="mt-1 w-full rounded-xl border border-[#DCE5F2] px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="mycompassexport-followup-observation" className="block text-xs font-bold text-[#526591]">الملاحظة أو القياس المرصود</label>
              <input id="mycompassexport-followup-observation"
                type="text"
                value={followup.observation}
                onChange={(e) => { setFollowupSaved(false); setFollowup((f) => ({ ...f, observation: e.target.value })); }}
                placeholder="مثال: انخفض زمن الانتقال وأصبحت الأدوار أوضح دون أسئلة متكررة"
                className="mt-1 w-full rounded-xl border border-[#DCE5F2] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold">العائق الذي واجهتِه
              <input className="luxury-input mt-1 w-full rounded-xl p-3" value={followup.barrier} onChange={e => {setFollowupSaved(false); setFollowup(f => ({...f, barrier: e.target.value}));}} />
            </label>
            <label className="text-xs font-bold">التعديل القادم
              <input className="luxury-input mt-1 w-full rounded-xl p-3" value={followup.nextAdjustment} onChange={e => {setFollowupSaved(false); setFollowup(f => ({...f, nextAdjustment: e.target.value}));}} />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {followupSaved ? (
              <span className="text-xs font-bold text-emerald-700">
                {isSameDayEarlyFollowup || Boolean(followupWait)
                  ? 'تم حفظ مسودة متابعة مبكرة (تُؤكَّد بعد مرور أسبوع من التطبيق) ✓'
                  : 'تم حفظ متابعة الأسبوع بنجاح ✓'}
              </span>
            ) : (
              <span className="text-xs text-[#526591]">يمكنك حفظ مسودة مبكرة الآن أو العودة لاحقًا عبر رابطك الشخصي.</span>
            )}
            <button
              type="button"
              disabled={savingFollowup}
              onClick={handleSaveFollowup}
              className="rounded-xl bg-[#0D9488] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0F766E] disabled:opacity-60"
            >
              {savingFollowup ? 'جارٍ الحفظ...' : 'حفظ متابعة التطبيق'}
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
};
