import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useSearchParams, useLocation, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, ArrowRight, Sparkles, Lock, CheckCircle2, UserCheck, Compass } from 'lucide-react';
import { api } from '../lib/api';
import { DraftContext, clearDraft, readDraft } from '../lib/workshopDraft';
import { soundEngine } from '../lib/sound';
import {
  PRE_ASSESSMENT_QUESTIONS,
  POST_ASSESSMENT_QUESTIONS,
  STAGE_META,
  STAGE_ORDER,
  WARMUP_CHALLENGES,
} from '../../shared/workshopContent';
import type {
  ClassroomStationData,
  GoalStationData,
  ParticipantBundle,
  PriorityStationData,
  SchoolConfig,
  TimeStationData,
  WeekPlanData,
  WorkshopStage,
  StationKey,
} from '../../shared/types';
import { Compass3D } from '../components/Compass3D';
import { SunlitVideoCurtain } from '../components/SunlitVideoCurtain';
import { AmbientStageBg } from '../components/AmbientStageBg';
import { MiniCompassProgress } from '../components/MiniCompassProgress';
import { BouslaAIFloating } from '../components/BouslaAIFloating';
import { PublicPlatformFooter } from '../components/PublicPlatformFooter';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { AssessmentView } from '../components/stations/AssessmentView';
import { StationGoal } from '../components/stations/StationGoal';
import { StationPriority } from '../components/stations/StationPriority';
import { StationTime } from '../components/stations/StationTime';
import { StationClassroom } from '../components/stations/StationClassroom';
import { MyCompassExport } from '../components/MyCompassExport';
import { CertificateView } from '../components/CertificateView';

function safeParse<T>(json?: string): Partial<T> | undefined {
  if (!json) return undefined;
  try {
    return JSON.parse(json) as Partial<T>;
  } catch {
    return undefined;
  }
}

function getCompletedStages(bundle: ParticipantBundle) {
  const completedStages: WorkshopStage[] = [];
  if (bundle.participant.warmup_challenge) completedStages.push('warmup');
  if (bundle.assessments.some((a) => a.attempt_type === 'pre')) completedStages.push('pre');
  if (bundle.products.goal?.status === 'saved') completedStages.push('goal');
  if (bundle.products.priority?.status === 'saved') completedStages.push('priority');
  if (bundle.products.time?.status === 'saved') completedStages.push('time');
  if (bundle.products.classroom?.status === 'saved') completedStages.push('classroom');
  if (bundle.assessments.some((a) => a.attempt_type === 'post')) completedStages.push('post');
  if (bundle.products.week_plan?.status === 'saved') completedStages.push('week_plan');
  if (bundle.certificate) completedStages.push('certificate');

  return completedStages;
}

function resumeStage(bundle: ParticipantBundle): WorkshopStage {
  if (bundle.school.mode === 'live') return bundle.school.active_stage;
  const completed = getCompletedStages(bundle);
  return STAGE_ORDER.find(stage => !completed.includes(stage)) ?? 'certificate';
}

export const WorkshopPage: React.FC = () => {
  const { slug = 'demo' } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const recoveryToken = new URLSearchParams(location.hash.slice(1)).get('resume') || searchParams.get('resume');
  const skipCurtainFromNav = Boolean(
    (location.state as { skipCurtain?: boolean } | null)?.skipCurtain || recoveryToken
  );

  const [retry, setRetry] = useState(0);
  const [conflict, setConflict] = useState<ParticipantBundle | null>(null);
  const [draftEpoch, setDraftEpoch] = useState(0);
  const savingRef = useRef(false);
  const [school, setSchool] = useState<SchoolConfig | null>(null);
  const [bundle, setBundle] = useState<ParticipantBundle | null>(null);
  const [stage, setStage] = useState<WorkshopStage>('warmup');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  // Join form state
  const [displayName, setDisplayName] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  // Sync status indicator
  const [syncStatus, setSyncStatus] = useState<'idle' | 'saving' | 'saved' | 'local' | 'error'>('idle');
  const [toast, setToast] = useState('');
  const [curtainDismissed, setCurtainDismissed] = useState(skipCurtainFromNav);

  const storageKey = `bousla_token_${slug.toLowerCase()}`;

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  // Load school & attempt resume
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPageError('');
    setJoinError('');
    setSchool(null);
    setBundle(null);
    setStage('warmup');

    const linkToken = recoveryToken;

    const init = async () => {
      try {
        const schoolRes = await api.getSchool(slug);
        if (cancelled) return;
        setSchool(schoolRes.school);

        const canonicalKey = 'bousla_token_' + schoolRes.school.slug.toLowerCase();
        const resumeToken = linkToken || localStorage.getItem(canonicalKey) || localStorage.getItem(storageKey);
        if (resumeToken) {
          try {
            const pBundle = await api.getParticipant(resumeToken);
            if (!cancelled && pBundle.school.slug.toLowerCase() === schoolRes.school.slug.toLowerCase()) {
              localStorage.setItem(canonicalKey, pBundle.participant.recovery_token);
              setBundle(pBundle);
              setStage(resumeStage(pBundle));
              if (linkToken) {
                const clean = new URL(window.location.href);
                clean.searchParams.delete('resume');
                clean.hash = '';
                window.history.replaceState(window.history.state, '', clean);
              }
            } else if (!cancelled && linkToken) {
              throw new Error('رابط الاستكمال يخص ورشة أخرى. استخدمي رابط ورشتك الشخصي.');
            }
          } catch (err) {
            if (cancelled) return;
            const status = (err as { status?: number }).status;
            if (!linkToken && (status === 401 || status === 404 || status === 410)) {
              localStorage.removeItem(canonicalKey);
              localStorage.removeItem(storageKey);
            } else {
              throw err;
            }
          }
        }
      } catch (err: any) {
        if (!cancelled) setPageError(err?.message || 'تعذر تحميل بيانات الورشة.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    init();
    return () => {
      cancelled = true;
    };
  }, [slug, recoveryToken, storageKey, retry]);

  // Live Mode Polling: sync school active_stage smoothly without erasing drafts!
  useEffect(() => {
    if (!bundle) return;
    let cancelled = false;
    let polling = false;
    const activeSlug = bundle.school.slug;
    const token = bundle.participant.recovery_token;
    let previousStage = bundle.school.active_stage;
    const timer = setInterval(async () => {
      if (polling || document.hidden || savingRef.current) return;
      polling = true;
      try {
        const current = stage === 'certificate' ? await api.getParticipant(token) : null;
        const school = current?.school ?? (await api.getSchool(activeSlug)).school;
        if (cancelled || savingRef.current) return;
        setSchool(school);
        setBundle(prev => current ?? (prev && { ...prev, school }));
        if (school.mode === 'live' && school.active_stage !== previousStage) {
          showToast('فتحت المدرّبة محطة ' + STAGE_META[school.active_stage].title);
        }
        previousStage = school.active_stage;
      } catch {
        // Keep the open form available while connectivity recovers.
      } finally { polling = false; }
    }, 6000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [bundle?.participant.id, stage]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school || displayName.trim().length < 2) {
      setJoinError('يرجى كتابة اسمك الكامل كما ترغبين ظهوره في الشهادة.');
      return;
    }
    setJoining(true);
    setJoinError('');
    try {
      const pBundle = await api.joinWorkshop(school.slug, { displayName: displayName.trim() });
      localStorage.setItem('bousla_token_' + pBundle.school.slug.toLowerCase(), pBundle.participant.recovery_token);
      setBundle(pBundle);
      setStage(resumeStage(pBundle));
      soundEngine.playSuccess();
    } catch (err: any) {
      setJoinError(err?.message || 'تعذر الانضمام، حاولي مجددًا.');
    } finally {
      setJoining(false);
    }
  };

  const completedStages = bundle ? getCompletedStages(bundle) : [];
  const completionPct = Math.round((completedStages.length / STAGE_ORDER.length) * 100);

  const navigateStage = useCallback(
    (next: WorkshopStage) => {
      if (savingRef.current) return;
      if (bundle?.school.mode === 'live') {
        const liveIdx = STAGE_ORDER.indexOf(bundle.school.active_stage);
        const targetIdx = STAGE_ORDER.indexOf(next);
        if (targetIdx > liveIdx) {
          showToast('هذه المحطة ستُفتح فور انتقال المدرّبة إليها.');
          return;
        }
      }
      setConflict(null);
      setSyncStatus('idle');
      setStage(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [bundle?.school.mode, bundle?.school.active_stage]
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-3">
          <Compass className="mx-auto h-10 w-10 animate-spin text-[#2553EB]" />
          <p className="text-sm font-bold text-[#526591]">جارٍ تجهيز البوصلة التربوية...</p>
        </div>
      </div>
    );
  }

  if (pageError || !school) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="studio-card max-w-md rounded-3xl p-8 text-center space-y-4">
          <p className="text-lg font-bold text-[#0F1D4A]">{pageError || 'تعذر العثور على هذه الورشة.'}</p>
          <button type="button" className="rounded-xl border p-2" onClick={() => setRetry(n => n + 1)}>إعادة المحاولة</button>
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-xl bg-[#2553EB] px-5 py-2.5 text-sm font-bold text-white"
          >
            العودة للصفحة الرئيسية
          </Link>
        </div>
      </div>
    );
  }

  // ==================== ALWAYS SHOW SUNLIT VIDEO CURTAIN ON ENTRY (EVEN FOR RETURNING USERS!) ====================
  if (!curtainDismissed) {
    return (
      <>
        <SunlitVideoCurtain
          title={school.workshop_title.split(':')[0] || 'البوصلة التربوية'}
          subtitle={school.workshop_title.split(':')[1]?.trim() || 'أسرار إدارة الوقت والصف'}
          schoolName={school.school_name}
          schoolSlug={school.slug}
          presenterLabel={`${school.presenter_role}: أ. ${school.presenter_name}`}
          principalName={school.principal_name}
          durationMinutes={school.duration_minutes}
          sessionDate={school.session_date}
          sessionMode={school.mode}
          isDemo={Boolean(school.is_demo)}
          returningName={bundle?.participant.display_name}
          onEnter={() => setCurtainDismissed(true)}
        />
        {Boolean(school.is_demo) && <PublicPlatformFooter flushTop />}
      </>
    );
  }

  if (!bundle) {
    return (
      <div className="relative min-h-screen flex flex-col text-[#0F1D4A]">
        <AmbientStageBg stage="warmup" />
        <header className="border-b border-[#DCE5F2] bg-white/88 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setCurtainDismissed(false)}
                aria-label="العودة إلى الافتتاحية"
                title="العودة إلى الافتتاحية"
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl border border-[#DCE5F2] bg-white px-2.5 text-xs font-bold text-[#4B5D8A] transition hover:border-[#2553EB] hover:text-[#2553EB] shrink-0"
              >
                <ArrowRight className="h-4 w-4" />
                <span className="hidden sm:inline">رجوع</span>
              </button>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2553EB] to-[#0D9488] text-white">
                <Compass className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#0F1D4A]">{school.school_name}</p>
                <p className="truncate text-[11px] font-bold text-[#2553EB]">
                  {school.presenter_role}: أ. {school.presenter_name}
                </p>
              </div>
            </div>
            <Link
              to={`/presenter/${school.slug}`}
              className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-[#2553EB] bg-white px-3.5 py-2 text-xs font-bold text-[#2553EB] hover:bg-[#2553EB] hover:text-white"
            >
              دخول المدرّبة
            </Link>
          </div>
        </header>

        <main className="mx-auto flex-1 w-full max-w-6xl px-4 py-8 sm:py-12">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              className="lg:col-span-6 space-y-5"
            >
              {Boolean(school.is_demo) && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                  نسخة تجريبية
                </span>
              )}

              <div className="inline-flex items-center gap-2 rounded-full border border-[#0D9488]/25 bg-[#F0FDFA] px-3.5 py-1.5 text-xs font-bold text-[#0F766E]">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <span>ورشة تفاعلية • {school.duration_minutes} دقيقة</span>
              </div>

              <h1 className="text-4xl sm:text-5xl font-bold leading-tight text-[#0F1D4A]">
                {school.workshop_title.split(':')[0]}
                <span className="mt-1.5 block text-2xl sm:text-3xl font-bold text-[#2553EB]">
                  {school.workshop_title.split(':')[1] || 'أسرار إدارة الوقت والصف'}
                </span>
              </h1>

              <p className="text-base text-[#4B5D8A] leading-relaxed">
                {Boolean(school.is_demo) ? 'في هذه التجربة' : 'في ورشة ' + school.school_name} تبنين خطة
                <strong className="text-[#2553EB]"> «بوصلة حصتي» </strong>
                عبر أربعة أنشطة تطبيقية وقياسين قبلي وبعدي.
                {Boolean(school.is_demo) ? ' وفي الختام ترين نموذجًا لشهادة الحضور.' : ' وتصدر شهادة الحضور عند استيفاء متطلبات الورشة.'}
              </p>

              {/* 1-Step Google OR Name Entry Card */}
              <form onSubmit={handleJoin} className="studio-card rounded-3xl p-6 space-y-4">
                <div className="flex items-center justify-between text-xs font-semibold text-[#526591]">
                  <span>رمز الجلسة مرتبط تلقائيًا:</span>
                  <span className="rounded-lg bg-[#EBF3FF] px-2.5 py-1 font-mono font-bold text-[#2553EB]">
                    {school.join_code}
                  </span>
                </div>

                <GoogleSignInButton
                  label="أو الدخول بالاسم فقط بدون حساب"
                  onCredential={async (credential) => {
                    const pBundle = await api.joinWithGoogle(school.slug, credential);
                    localStorage.setItem('bousla_token_' + pBundle.school.slug.toLowerCase(), pBundle.participant.recovery_token);
                    setBundle(pBundle);
                    setStage(resumeStage(pBundle));
                    soundEngine.playSuccess();
                  }}
                />

                <div>
                  <label htmlFor="teacher-name" className="block text-sm font-bold text-[#0F1D4A]">
                    اسمك الكامل (كما ترغبين ظهوره في شهادة الحضور) *
                  </label>
                  <input
                    id="teacher-name"
                    autoComplete="name"
                    maxLength={100}
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      setJoinError('');
                    }}
                    placeholder="مثال: أ. سارة محمد العتيبي"
                    className="luxury-input mt-2 min-h-[48px] w-full rounded-xl px-4 text-base font-semibold"
                  />
                </div>

                {joinError && <p role="alert" className="text-sm font-bold text-rose-700">{joinError}</p>}

                <button
                  type="submit"
                  disabled={joining}
                  className="bousla-primary min-h-[52px] w-full gap-2 px-6 text-base"
                >
                  <UserCheck className="h-5 w-5" />
                  <span>{joining ? 'جارٍ الدخول للورشة...' : 'ابدئي الرحلة الآن'}</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#526591]">
                <span>
                  {school.presenter_role}: <strong className="text-[#0F1D4A]">أ. {school.presenter_name}</strong>
                </span>
                {school.principal_name && (
                  <span>
                    مديرة المدرسة: <strong className="text-[#0F1D4A]">أ. {school.principal_name}</strong>
                  </span>
                )}
                <div className="landing-guide"><BouslaAIFloating stage="join" /></div>
              </div>
            </motion.div>

            <div className="lg:col-span-6">
              <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#0B1636] via-[#132961] to-[#0D3D4E] border border-amber-300/25 shadow-2xl shadow-[#0B1636]/25 p-4 sm:p-6">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-amber-400/18 blur-3xl"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-20 -left-20 h-56 w-56 rounded-full bg-teal-400/20 blur-3xl"
                />
                <div className="relative z-10">
                  <Compass3D />
                </div>
              </div>
            </div>
          </div>
        </main>
        {Boolean(school.is_demo) && <PublicPlatformFooter />}
      </div>
    );
  }

  // ==================== AUTHENTICATED PARTICIPANT WORKSHOP FLOW ====================
  const draftKey = 'bousla_draft_' + bundle.participant.id + '_' + stage;
  const product = bundle.products[stage as StationKey];
  const revision = product?.revision ?? 0;
  const applySave = async (action: () => Promise<ParticipantBundle>, clearLocal = false) => {
    savingRef.current = true;
    setSyncStatus('saving');
    try {
      const saved = await action();
      if (clearLocal) clearDraft(draftKey);
      setBundle(saved);
      setSyncStatus('saved');
    } catch (error) {
      setSyncStatus('error');
      throw error;
    } finally {
      savingRef.current = false;
    }
  };
  const saveStation = async (key: StationKey, data: unknown, selfCheck?: unknown, aiFeedback?: string) => {
    try {
      await applySave(async () => (await api.saveStation(bundle.participant.recovery_token, key, {
        data, selfCheck, aiFeedback, status: 'saved', expectedRevision: readDraft(draftKey)?.revision ?? revision,
      })).bundle, true);
    } catch (error) {
      if ((error as { status?: number }).status === 409) {
        const fresh = await api.getParticipant(bundle.participant.recovery_token);
        if ((fresh.products[key]?.revision ?? 0) !== (readDraft(draftKey)?.revision ?? revision)) setConflict(fresh);
      }
      throw error;
    }
  };
  const preAttempt = bundle.assessments.find((a) => a.attempt_type === 'pre');
  const postAttempt = bundle.assessments.find((a) => a.attempt_type === 'post');
  const currentStageIdx = STAGE_ORDER.indexOf(stage);
  const prevStage = currentStageIdx > 0 ? STAGE_ORDER[currentStageIdx - 1] : null;
  const nextStage = currentStageIdx < STAGE_ORDER.length - 1 ? STAGE_ORDER[currentStageIdx + 1] : null;
  const isNextLockedByLive =
    Boolean(nextStage) &&
    bundle.school.mode === 'live' &&
    STAGE_ORDER.indexOf(nextStage!) > STAGE_ORDER.indexOf(bundle.school.active_stage);
  const isLiveLockedAhead =
    bundle.school.mode === 'live' && currentStageIdx > STAGE_ORDER.indexOf(bundle.school.active_stage);

  return (
    <div className="relative min-h-screen flex flex-col pb-28">
      <AmbientStageBg stage={stage} />
      <MiniCompassProgress
        currentStage={stage}
        completedStages={completedStages}
        onNavigate={navigateStage}
        onReplayCurtain={() => setCurtainDismissed(false)}
        liveStage={bundle.school.mode === 'live' ? bundle.school.active_stage : undefined}
        syncStatus={syncStatus === 'idle' && readDraft(draftKey) ? 'local' : syncStatus}
        schoolName={`${bundle.school.school_name} • ${bundle.participant.display_name}`}
      />

      {/* Live Mode Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            role="status"
            className="no-print fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto w-fit max-w-[calc(100%-1.5rem)] rounded-2xl bg-[#0F1D4A] px-5 py-3 text-sm font-bold text-white shadow-xl flex items-center gap-3"
          >
            <span>{toast}</span>
            {bundle.school.mode === 'live' && bundle.school.active_stage !== stage && (
              <button
                type="button"
                onClick={() => {
                  setStage(bundle.school.active_stage);
                  setToast('');
                }}
                className="rounded-lg bg-[#2553EB] px-3 py-1 text-xs font-bold text-white"
              >
                انتقلي الآن
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 sm:pt-8">
        {isLiveLockedAhead ? (
          <div className="studio-card mx-auto max-w-xl rounded-3xl p-8 text-center space-y-4">
            <Lock className="mx-auto h-10 w-10 text-[#2553EB]" />
            <h2 className="text-xl font-bold text-[#0F1D4A]">الجلسة الحية: بانتظار فتح المحطة من المدرّبة</h2>
            <p className="text-sm text-[#526591]">
              المرحلة المفتوحة حاليًا هي: <strong>{STAGE_META[bundle.school.active_stage].title}</strong>
            </p>
            <button
              type="button"
              onClick={() => setStage(bundle.school.active_stage)}
              className="rounded-xl bg-[#2553EB] px-6 py-2.5 text-sm font-bold text-white"
            >
              العودة للمرحلة الحالية
            </button>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={stage + draftEpoch}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
            <DraftContext.Provider value={{ key: draftKey, revision, onChange: stored => setSyncStatus(stored ? 'local' : 'error') }}>
            {conflict && (
              <section role="alert" className="studio-card mb-4 rounded-2xl p-4 space-y-3">
                <h2 className="font-bold">حُفظت نسخة أحدث على جهاز آخر</h2>
                <p className="text-sm">مسودتك ما زالت في الحقول. قارنيها بآخر نسخة ثم اختاري ما تريدين الاحتفاظ به.</p>
                <details><summary>عرض آخر نسخة محفوظة</summary><p className="whitespace-pre-wrap break-words p-2 text-sm">{Object.values(safeParse<Record<string, unknown>>(conflict.products[stage as StationKey]?.data_json) || {}).filter(v => typeof v === 'string' && v).join(' • ')}</p></details>
                <div className="flex flex-wrap gap-3">
                  <button className="rounded-xl border p-2" onClick={() => { clearDraft(draftKey); setBundle(conflict); setConflict(null); setDraftEpoch(n => n + 1); setSyncStatus('saved'); }}>استخدام النسخة المحفوظة</button>
                  <button className="rounded-xl border p-2" onClick={() => {
                    const local = readDraft(draftKey);
                    if (local) localStorage.setItem(draftKey, JSON.stringify({...local, revision: conflict.products[stage as StationKey]?.revision ?? 0}));
                    setBundle(conflict); setConflict(null); setSyncStatus('local');
                  }}>الإبقاء على مسودتي وتحريرها</button>
                </div>
              </section>
            )}
            {/* STAGE 1: WARMUP */}
            {stage === 'warmup' && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                className="mx-auto max-w-3xl space-y-6"
              >
                <div className="studio-card overflow-hidden rounded-3xl">
                  {/* Sunlit Visual Header + Saudi Guide Bubble */}
                  <div className="relative h-44 sm:h-52 w-full">
                    <img
                      src="/media/hero-poster.jpg"
                      alt="الافتتاح والتهيئة"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0F1D4A]/85 via-[#0F1D4A]/35 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 flex items-end gap-4 p-5 text-white">
                      <img
                        src="/media/guide-maram.jpg"
                        alt="أ. مرام"
                        className="h-14 w-14 shrink-0 rounded-full border-2 border-white object-cover shadow-lg"
                      />
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold backdrop-blur-md">
                          الافتتاح والتهيئة • ٣ دقائق
                        </span>
                        <h2 className="mt-1 text-2xl sm:text-3xl font-bold">
                          أهلًا بكِ{' '}
                          {/^(أ\.|أ\/|الأستاذة)/.test(bundle.participant.display_name.trim())
                            ? bundle.participant.display_name
                            : `أ. ${bundle.participant.display_name}`}
                        </h2>
                      </div>
                    </div>
                  </div>

                  <div className="p-6 sm:p-8">
                    <p className="text-base text-[#4B5D8A] font-medium">
                      «خطة الحصة جاهزة، لكن الوقت ينتهي قبل أن أعرف ما تعلمته الطالبات» — اختاري التحدي الأقرب لواقعك
                      اليومي لنبدأ القياس القبلي:
                    </p>

                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                      {WARMUP_CHALLENGES.map((ch) => {
                        const active = bundle.participant.warmup_challenge === ch.id;
                        return (
                          <button
                            key={ch.id}
                            aria-pressed={active}
                            disabled={syncStatus === 'saving'}
                            type="button"
                            onClick={async () => {
                              soundEngine.playTick();
                              try {
                                await applySave(() => api.updateProfile(bundle.participant.recovery_token, {warmupChallenge: ch.id}));
                              } catch { showToast('تعذر حفظ التحدي. أعيدي اختياره عند عودة الاتصال.'); }

                            }}
                            className={`rounded-2xl border p-4 text-right transition-all ${
                              active
                                ? 'border-[#2553EB] bg-[#EBF3FF] ring-2 ring-[#2553EB]/20'
                                : 'border-[#DCE5F2] bg-white hover:border-[#2553EB]/50'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-bold text-[#0F1D4A]">{ch.title}</span>
                              {active && <CheckCircle2 className="h-5 w-5 shrink-0 text-[#2553EB]" />}
                            </div>
                            <p className="mt-1 text-xs text-[#526591] leading-relaxed">{ch.subtitle}</p>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-6 flex justify-end">
                      <button
                        type="button"
                        disabled={!bundle.participant.warmup_challenge}
                        onClick={() => navigateStage('pre')}
                        className="bousla-primary min-h-[50px] gap-2 px-8 py-3 text-base"
                      >
                        <span>الانتقال إلى القياس القبلي (٣ دقائق)</span>
                        <ArrowLeft className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* STAGE 2: PRE-ASSESSMENT */}
            {stage === 'pre' && (
              <AssessmentView
                type="pre"
                questions={PRE_ASSESSMENT_QUESTIONS}
                existingAttempt={preAttempt}
                showExplanations={Boolean(postAttempt)}
                nextStageLocked={
                  bundle.school.mode === 'live' &&
                  STAGE_ORDER.indexOf('goal') > STAGE_ORDER.indexOf(bundle.school.active_stage)
                }
                onSubmit={async (answers) => {
                  await applySave(async () => (await api.submitAssessment(bundle.participant.recovery_token, {
                    attemptType: 'pre',
                    answers,
                  })).bundle, true);
                }}
                onContinue={() => navigateStage('goal')}
              />
            )}

            {/* STAGE 3: GOAL */}
            {stage === 'goal' && (
              <StationGoal
                initialData={safeParse<GoalStationData>(bundle.products.goal?.data_json)}
                initialSelfCheck={safeParse(bundle.products.goal?.self_check_json)}
                initialAiFeedback={bundle.products.goal?.ai_feedback}
                defaultLessonTopic={bundle.participant.lesson_topic}
                defaultGrade={bundle.participant.grade_level}
                onSave={async (data, selfCheck, aiFeedback) => {
                  await saveStation('goal', data, selfCheck, aiFeedback);
                  navigateStage('priority');
                }}
              />
            )}

            {/* STAGE 4: PRIORITY */}
            {stage === 'priority' && (
              <StationPriority
                initialData={safeParse<PriorityStationData>(bundle.products.priority?.data_json)}
                onSave={async (data) => {
                  await saveStation('priority', data);
                  navigateStage('time');
                }}
              />
            )}

            {/* STAGE 5: TIME */}
            {stage === 'time' && (
              <StationTime
                initialData={safeParse<TimeStationData>(bundle.products.time?.data_json)}
                onSave={async (data) => {
                  await saveStation('time', data);
                  navigateStage('classroom');
                }}
              />
            )}

            {/* STAGE 6: CLASSROOM */}
            {stage === 'classroom' && (
              <StationClassroom
                initialData={safeParse<ClassroomStationData>(bundle.products.classroom?.data_json)}
                initialAiFeedback={bundle.products.classroom?.ai_feedback}
                onSave={async (data, aiFeedback) => {
                  await saveStation('classroom', data, undefined, aiFeedback);
                  navigateStage('post');
                }}
              />
            )}

            {/* STAGE 7: POST-ASSESSMENT */}
            {stage === 'post' && (
              <AssessmentView
                type="post"
                questions={POST_ASSESSMENT_QUESTIONS}
                existingAttempt={postAttempt}
                showExplanations={true}
                nextStageLocked={
                  bundle.school.mode === 'live' &&
                  STAGE_ORDER.indexOf('week_plan') > STAGE_ORDER.indexOf(bundle.school.active_stage)
                }
                onSubmit={async (answers) => {
                  await applySave(async () => (await api.submitAssessment(bundle.participant.recovery_token, {
                    attemptType: 'post',
                    answers,
                  })).bundle, true);
                }}
                onContinue={() => navigateStage('week_plan')}
              />
            )}

            {/* STAGE 8: MY COMPASS PLAN */}
            {stage === 'week_plan' && (
              <MyCompassExport
                bundle={bundle}
                onSaveWeekPlan={async (data: WeekPlanData) => {
                  await saveStation('week_plan', data);
                }}
                onSubmitFollowup={async (payload) => {
                  await applySave(async () => (await api.submitFollowup(bundle.participant.recovery_token, payload)).bundle);
                }}
                onGoToCertificate={() => navigateStage('certificate')}
                onNavigateStage={navigateStage}
              />
            )}

            {/* STAGE 9: CERTIFICATE */}
            {stage === 'certificate' && (
              <CertificateView
                bundle={bundle}
                onUpdateName={async (newName) => {
                  await applySave(() => api.updateProfile(bundle.participant.recovery_token, { displayName: newName }));
                }}
                onRequestCertificate={async () => {
                  await applySave(async () => (await api.requestCertificate(bundle.participant.recovery_token)).bundle);
                }}
                onSubmitSatisfaction={async (rating, note) => {
                  await applySave(async () => (await api.submitSatisfaction(bundle.participant.recovery_token, { rating, note })).bundle);
                }}
              />
            )}
            </DraftContext.Provider>
            </motion.div>
          </AnimatePresence>
        )}
      </main>
      {Boolean(school.is_demo) && <PublicPlatformFooter />}

      {/* Touch-Friendly Stage Navigation Bar (in-flow on mobile to avoid covering Q1/AI button, floating on desktop) */}
      <nav
        aria-label="التنقل بين محطات الورشة"
        className="no-print mx-auto mt-6 w-full max-w-3xl px-3 sm:px-4 lg:fixed lg:bottom-[calc(.75rem+env(safe-area-inset-bottom))] lg:inset-x-3 lg:z-40 lg:mt-0 lg:px-0"
      >
        <div className="studio-card flex items-center justify-between gap-2 rounded-2xl px-3 py-2 sm:px-4 sm:py-2.5 shadow-xl shadow-[#0F1D4A]/12">
          <button
            type="button"
            disabled={!prevStage}
            onClick={() => {
              if (prevStage) {
                soundEngine.playTick();
                navigateStage(prevStage);
              }
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#DCE5F2] bg-white px-3 sm:px-4 text-xs sm:text-sm font-bold text-[#0F1D4A] transition hover:border-[#2553EB] hover:text-[#2553EB] disabled:opacity-40 disabled:pointer-events-none"
          >
            <ArrowRight className="h-4 w-4 shrink-0" />
            <span>السابق</span>
          </button>

          <div className="min-w-0 flex-1 text-center px-1">
            <p className="hidden truncate text-xs font-extrabold text-[#0F1D4A] min-[400px]:block sm:text-sm">
              {STAGE_META[stage].title}
            </p>
            <p className="whitespace-nowrap text-xs font-bold text-[#0F766E]">
              <span className="hidden min-[400px]:inline">الإنجاز {completionPct}٪ ({completedStages.length}/{STAGE_ORDER.length})</span>
              <span className="min-[400px]:hidden"><span className="sr-only">الخطوات المكتملة </span><bdi dir="ltr">{completedStages.length}/{STAGE_ORDER.length}</bdi></span>
            </p>
          </div>

          <button
            type="button"
            disabled={!nextStage || isNextLockedByLive}
            onClick={() => {
              if (nextStage) {
                soundEngine.playTick();
                navigateStage(nextStage);
              }
            }}
            className="bousla-primary min-h-11 gap-1.5 px-3.5 text-xs sm:px-5 sm:text-sm"
          >
            <span>{isNextLockedByLive ? 'بانتظار المدرّبة' : 'التالي'}</span>
            {isNextLockedByLive ? <Lock className="h-3.5 w-3.5 shrink-0" /> : <ArrowLeft className="h-4 w-4 shrink-0" />}
          </button>
        </div>
      </nav>

      <BouslaAIFloating stage={stage} lifted />
    </div>
  );
};
