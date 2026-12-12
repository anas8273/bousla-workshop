import { cleanWorkshopPath, journeyState, journeyStep } from '../lib/navigation';
import { HomeLink } from '../components/HomeLink';
import { durationLabel } from '../../shared/durationLabel';
import { ACTIVITY_STAGES, firstIncomplete, getCompletedStages, hasPreviousFiles, resumeStage } from '../../shared/workshopProgress';
import { IssuedCertificate } from '../components/IssuedCertificate';
import React, { useLayoutEffect, useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useSearchParams, useLocation, useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, ArrowRight, Sparkles, Lock, CheckCircle2, UserCheck, Compass } from 'lucide-react';
import { api } from '../lib/api';
import { DraftContext, clearDraft, readDraft, isTemporaryDraft } from '../lib/workshopDraft';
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

// A guest may use a browser that blocks storage. A successful join must never look like a failed one.
function lookupSession(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function storeLocally(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    return true;
  } catch { return false; }
}

export const WorkshopPage: React.FC = () => {
  const { slug = 'demo' } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const restoredLink = useRef(false);
  const currentEntry = useRef(location.key);
  useLayoutEffect(() => {
    currentEntry.current = location.key;
    return () => { currentEntry.current = ''; };
  }, [location.key]);
  const recoveryToken = new URLSearchParams(location.hash.slice(1)).get('resume') || searchParams.get('resume');
  const skipCurtainFromNav = Boolean(
    (location.state as { skipCurtain?: boolean } | null)?.skipCurtain || recoveryToken
  );

  const [retry, setRetry] = useState(0);
  const [conflict, setConflict] = useState<ParticipantBundle | null>(null);
  const [draftEpoch, setDraftEpoch] = useState(0);
  const savingRef = useRef(false);
  const saveVersion = useRef(0);
  const [school, setSchool] = useState<SchoolConfig | null>(null);
  const [bundle, setBundle] = useState<ParticipantBundle | null>(null);
  const [initialStage, setInitialStage] = useState<WorkshopStage>('warmup');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  // Join form state
  const [displayName, setDisplayName] = useState('');
  const [storageLimited, setStorageLimited] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  // Sync status indicator
  const [syncStatus, setSyncStatus] = useState<'idle' | 'saving' | 'saved' | 'local' | 'error'>('idle');
  const [toast, setToast] = useState('');
  const curtainDismissed = skipCurtainFromNav;
  const stage = bundle ? journeyStep(location.state, bundle, initialStage) : 'warmup';
  const changeScreen = useCallback((open: boolean, next: WorkshopStage, record: ParticipantBundle | null, replace = false) => {
    if (location.key !== currentEntry.current) return;
    navigate(cleanWorkshopPath(location.pathname, location.search), {
      state: journeyState(open, record, next), replace,
    });
  }, [navigate, location]);
  const showOpening = () => {
    if (savingRef.current || joining) return;
    changeScreen(false, stage, bundle);
  };

  // A CTA can be below the fold on a phone. Do not retain its scroll position
  // when switching from the film to the form or to a returning participant's files.
  useLayoutEffect(() => {
    if (!loading) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [loading, curtainDismissed, bundle?.participant.id, stage, location.key]);

  const storageKey = `bousla_token_${slug.toLowerCase()}`;

  const toastTimer = useRef<number | undefined>(undefined);
  const showToast = useCallback((msg: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(''), 4400);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  const [previousFileId, setPreviousFileId] = useState('');
  const waitingForClose = useRef(false);

  useLayoutEffect(() => {
    waitingForClose.current = false;
    setPreviousFileId('');
    setConflict(null);
    setSyncStatus('idle');
  }, [location.key, stage]);

  // Load once per school. Cleaning a private return link does not start a second request.
  useEffect(() => {
    if (!recoveryToken && restoredLink.current) {
      restoredLink.current = false;
      return;
    }
    let cancelled = false;
    setLoading(true);
    setPageError('');
    setJoinError('');
    setSchool(null);
    setPreviousFileId('');
    setBundle(null);
    waitingForClose.current = false;
    setInitialStage('warmup');

    const linkToken = recoveryToken;

    const init = async () => {
      try {
        const schoolRes = await api.getSchool(slug);
        if (cancelled) return;
        setSchool(schoolRes.school);

        const canonicalKey = 'bousla_token_' + schoolRes.school.slug.toLowerCase();
        const resumeToken = linkToken || lookupSession(canonicalKey) || lookupSession(storageKey);
        if (resumeToken) {
          try {
            const pBundle = await api.getParticipant(resumeToken);
            if (!cancelled && pBundle.school.slug.toLowerCase() === schoolRes.school.slug.toLowerCase()) {
              setStorageLimited(!storeLocally(canonicalKey, pBundle.participant.recovery_token));
              setBundle(pBundle);
              setInitialStage(resumeStage(pBundle));
              if (linkToken) {
                restoredLink.current = true;
                changeScreen(true, resumeStage(pBundle), pBundle, true);
              }
            } else if (!cancelled && linkToken) {
              throw new Error('رابط الاستكمال يخص ورشة أخرى. استخدمي رابط ورشتك الشخصي.');
            }
          } catch (err) {
            if (cancelled) return;
            const status = (err as { status?: number }).status;
            if (!linkToken && (status === 401 || status === 404 || status === 410)) {
              storeLocally(canonicalKey, null);
              storeLocally(storageKey, null);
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
    if (!bundle || !curtainDismissed) return;
    let cancelled = false;
    let polling = false;
    const activeSlug = bundle.school.slug;
    const token = bundle.participant.recovery_token;
    let previousStage = bundle.school.active_stage;
    let refreshCount = 0;
    const refresh = async () => {
      if (polling || document.hidden || savingRef.current) return;
      polling = true;
      const version = saveVersion.current;
      try {
        // Also surface certificates issued by the trainer while a participant is on another screen.
        const checkRecord = stage === 'certificate' || Boolean(previousFileId) || ++refreshCount % 5 === 0;
        const current = checkRecord ? await api.getParticipant(token) : null;
        const school = current?.school ?? (await api.getSchool(activeSlug)).school;
        if (cancelled || savingRef.current || version !== saveVersion.current) return;
        setSchool(school);
        setBundle(prev => {
          if (!prev || prev.participant.recovery_token !== token) return prev;
          if (current && stage === 'certificate') return current;
          // Do not overwrite unsaved work in another station.
          return { ...prev, school, certificate: current ? current.certificate : prev.certificate };
        });
        if (school.mode === 'live' && school.active_stage !== previousStage) {
          showToast(school.active_stage === 'certificate'
            ? 'فتحت المدرّبة الختام. أكملي أي خطوات متبقية.'
            : 'فتحت المدرّبة محطة ' + STAGE_META[school.active_stage].title);
        }
        previousStage = school.active_stage;
      } catch {
        // Keep the open form available while connectivity recovers.
      } finally { polling = false; }
    };
    if (stage === 'certificate' || previousFileId || bundle.school.mode === 'live') void refresh();
    const timer = setInterval(refresh, 6000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [bundle?.participant.id, stage, showToast, previousFileId, curtainDismissed]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joining) return;
    if (!school || displayName.trim().length < 2) {
      setJoinError('يرجى كتابة اسمك الكامل كما ترغبين ظهوره في الشهادة.');
      return;
    }
    setJoining(true);
    setJoinError('');
    try {
      const pBundle = await api.joinWorkshop(school.slug, { displayName: displayName.trim() });
      setStorageLimited(!storeLocally('bousla_token_' + pBundle.school.slug.toLowerCase(), pBundle.participant.recovery_token));
      setBundle(pBundle);
      setInitialStage(resumeStage(pBundle));
      soundEngine.playSuccess();
    } catch (err: any) {
      setJoinError(err?.message || 'تعذر الانضمام، حاولي مجددًا.');
    } finally {
      setJoining(false);
    }
  };

  const completedStages = bundle ? getCompletedStages(bundle) : [];
  const completionPct = Math.round((completedStages.length / ACTIVITY_STAGES.length) * 100);
  const missing = bundle && firstIncomplete(bundle);

  const navigateStage = useCallback(
    (next: WorkshopStage, saved = bundle) => {
      if (savingRef.current || !saved) return;
      if (next === 'certificate') {
        const incomplete = firstIncomplete(saved);
        if (incomplete) {
          next = incomplete;
          showToast('للوصول إلى الختام، أكملي ' + STAGE_META[incomplete].title + '.');
        }
      }
      if (saved.school.mode === 'live') {
        const liveIdx = STAGE_ORDER.indexOf(saved.school.active_stage);
        const targetIdx = STAGE_ORDER.indexOf(next);
        if (targetIdx > liveIdx && !(next === 'certificate' && saved.certificate)) {
          showToast('هذه المحطة ستُفتح فور انتقال المدرّبة إليها.');
          return;
        }
      }
      waitingForClose.current = false;
      setPreviousFileId('');
      setConflict(null);
      setSyncStatus('idle');
      if (next === stage) {
        window.scrollTo({ top: 0, behavior: 'instant' });
        return;
      }
      changeScreen(true, next, saved);
    },
    [bundle, showToast, changeScreen, stage]
  );

  // Move on only if the participant saved and asked to continue. Do not discard a new local edit.
  useEffect(() => {
    if (!curtainDismissed || !waitingForClose.current || !bundle || stage !== 'week_plan' || missing) return;
    if (syncStatus === 'error' || syncStatus === 'local') {
      waitingForClose.current = false;
      return;
    }
    if (syncStatus !== 'saving' && (bundle.school.mode === 'open' || bundle.school.active_stage === 'certificate' || bundle.certificate)) {
      setToast('');
      navigateStage('certificate');
    }
  }, [bundle, stage, missing, syncStatus, navigateStage, curtainDismissed]);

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
          <HomeLink
            className="inline-flex items-center gap-2 rounded-xl bg-[#2553EB] px-5 py-2.5 text-sm font-bold text-white"
          >
            العودة للصفحة الرئيسية
          </HomeLink>
        </div>
      </div>
    );
  }

  // A direct school link opens its own welcome. A code from the lobby skips the second film.
  if (!curtainDismissed) {
    return (
      <>
        <SunlitVideoCurtain
          title={school.workshop_title.split(':')[0] || 'البوصلة التربوية'}
          subtitle={school.workshop_title.split(':')[1]?.trim() || 'أسرار إدارة الوقت والصف'}
          schoolName={school.school_name}
          schoolSlug={school.slug}
          presenterLabel={`${school.presenter_role}: ${school.is_demo ? '' : 'أ. '}${school.presenter_name.replace(/^أ\.\s*/, '')}`}
          principalName={school.principal_name}
          durationMinutes={school.duration_minutes}
          sessionDate={school.session_date}
          sessionMode={school.mode}
          isDemo={Boolean(school.is_demo)}
          returningName={bundle?.participant.display_name}
          onEnter={() => changeScreen(true, stage, bundle)}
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
            <button
              type="button"
              onClick={showOpening}
              disabled={joining}
              aria-label="البوصلة التربوية، العودة إلى افتتاحية المدرسة"
              title="العودة إلى افتتاحية المدرسة"
              className="bousla-home flex min-h-11 min-w-0 items-center gap-2 text-right"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2553EB] to-[#0D9488] text-white">
                <Compass aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block break-words text-sm font-bold leading-snug text-[#0F1D4A]">{school.school_name}</span>
                <span className="block truncate text-[11px] font-bold text-[#2553EB]">
                  <ArrowRight aria-hidden="true" className="inline h-3.5 w-3.5" /> الافتتاحية
                </span>
              </span>
            </button>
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
              className="min-w-0 lg:col-span-6 space-y-5"
            >
              {Boolean(school.is_demo) && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                  نسخة تجريبية
                </span>
              )}

              <div className="inline-flex items-center gap-2 rounded-full border border-[#0D9488]/25 bg-[#F0FDFA] px-3.5 py-1.5 text-xs font-bold text-[#0F766E]">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <span>{school.mode === 'live' ? 'ورشة مباشرة' : 'ورشة تفاعلية'} • {durationLabel(school.duration_minutes)}</span>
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
                {' يُحفظ تقدّمك بعد كل خطوة.'}
              </p>

              {/* 1-Step Google OR Name Entry Card */}
              <form onSubmit={handleJoin} className="studio-card rounded-3xl p-4 sm:p-6 space-y-4">
                <p className="rounded-xl bg-teal-50 px-4 py-3 text-sm leading-relaxed text-teal-900">
                  سبق أن شاركتِ؟ افتحي رابط الاستكمال الشخصي أو عودي من المتصفح نفسه لاستكمال خطواتكِ. إدخال الاسم مجددًا ينشئ مشاركة جديدة.
                </p>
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
                    setStorageLimited(!storeLocally('bousla_token_' + pBundle.school.slug.toLowerCase(), pBundle.participant.recovery_token));
                    setBundle(pBundle);
                    setInitialStage(resumeStage(pBundle));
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
                  className="bousla-primary min-h-[52px] w-full gap-2 px-3 text-base"
                >
                  <UserCheck className="h-5 w-5" />
                  <span>{joining ? 'جارٍ الدخول للورشة...' : 'ابدئي الرحلة الآن'}</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#526591]">
                <span>
                  {school.presenter_role} <strong className="text-[#0F1D4A]">{school.is_demo ? '' : 'أ. '}{school.presenter_name.replace(/^أ\.\s*/, '')}</strong>
                </span>
                {school.principal_name && (
                  <span>
                    مديرة المدرسة <strong className="text-[#0F1D4A]">{school.is_demo ? '' : 'أ. '}{school.principal_name.replace(/^أ\.\s*/, '')}</strong>
                  </span>
                )}
              </div>
            </motion.div>

            <div className="min-w-0 lg:col-span-6">
              <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#0B1636] via-[#132961] to-[#0D3D4E] border border-amber-300/25 shadow-2xl shadow-[#0B1636]/25 p-4 sm:p-6">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-amber-200/25 blur-3xl"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-20 -left-20 h-56 w-56 rounded-full bg-teal-300/25 blur-3xl"
                />
                <div className="relative z-10">
                  <Compass3D />
                </div>
              </div>
            </div>
          </div>
        </main>
        <BouslaAIFloating stage="join" />
        {Boolean(school.is_demo) && <PublicPlatformFooter />}
      </div>
    );
  }

  // ==================== AUTHENTICATED PARTICIPANT WORKSHOP FLOW ====================
  const draftKey = 'bousla_draft_' + bundle.participant.id + '_' + stage;
  const product = bundle.products[stage as StationKey];
  const revision = product?.revision ?? 0;
  const applySave = async (action: () => Promise<ParticipantBundle>, clearLocal = false) => {
    saveVersion.current++;
    savingRef.current = true;
    setSyncStatus('saving');
    try {
      const saved = await action();
      if (clearLocal) clearDraft(draftKey);
      setBundle(saved);
      if (currentEntry.current === location.key) setSyncStatus('saved');
      return saved;
    } catch (error) {
      if (currentEntry.current === location.key) setSyncStatus('error');
      throw error;
    } finally {
      savingRef.current = false;
    }
  };
  const saveStation = async (key: StationKey, data: unknown, selfCheck?: unknown, aiFeedback?: string) => {
    try {
      return await applySave(async () => (await api.saveStation(bundle.participant.recovery_token, key, {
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
    Boolean(nextStage) && !(nextStage === 'certificate' && (bundle.certificate || (missing && missing !== 'week_plan'))) &&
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
        issued={Boolean(bundle.certificate)}
        onPreviousFiles={hasPreviousFiles(bundle) ? () => {
          setPreviousFileId(bundle.certificate!.id);
          window.scrollTo({ top: 0, behavior: 'instant' });
        } : undefined}
        onNavigate={navigateStage}
        onReplayCurtain={showOpening}
        liveStage={bundle.school.mode === 'live' ? bundle.school.active_stage : undefined}
        syncStatus={isTemporaryDraft(draftKey) && syncStatus !== 'saving'
          ? 'temporary' : syncStatus === 'idle' && readDraft(draftKey) ? 'local' : syncStatus}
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
            {bundle.school.mode === 'live' && bundle.school.active_stage !== stage &&
              !(bundle.school.active_stage === 'certificate' && missing === stage) && (
              <button
                type="button"
                onClick={() => {
                  navigateStage(bundle.school.active_stage);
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
        {storageLimited && <div className="no-print mx-auto mb-4 max-w-3xl rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          <label>متصفحكِ لا يحفظ الجلسة. احتفظي بهذا الرابط الخاص للعودة لشهادتكِ ولا تشاركيه مع أحد.
            <input dir="ltr" className="luxury-input mt-2 w-full rounded-xl p-3" readOnly onFocus={e => e.target.select()}
              value={`${window.location.origin}/s/${school.slug}#resume=${encodeURIComponent(bundle.participant.recovery_token)}`} />
          </label>
        </div>}
        {hasPreviousFiles(bundle) && bundle.certificate && previousFileId === bundle.certificate.id && (
          <section className="no-print mx-auto mb-4 max-w-4xl" aria-label="ملفات سبق إصدارها">
            <button type="button" className="mb-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-slate-800"
              onClick={() => setPreviousFileId('')}>إغلاق الملفات</button>
            <IssuedCertificate school={bundle.school} certificate={bundle.certificate} filesOnly />
          </section>
        )}
        {stage !== 'certificate' && !missing && (bundle.certificate || bundle.school.mode === 'open' || bundle.school.active_stage === 'certificate') && (
          <div className="no-print mb-3 text-center">
            <button type="button" onClick={() => navigateStage('certificate')}
              className="min-h-11 rounded-xl bg-teal-50 px-5 py-2 font-bold text-teal-900">
              {bundle.certificate ? 'عرض شهادتي وتنزيلها' : 'اكتملت الخطوات، انتقلي إلى الختام'}
            </button>
          </div>
        )}
        {isLiveLockedAhead && stage === 'certificate' && !missing && bundle.certificate ? (
          <div className="mx-auto max-w-4xl">
            <IssuedCertificate school={bundle.school} certificate={bundle.certificate}/>
          </div>
        ) : isLiveLockedAhead ? (
          <div className="studio-card mx-auto max-w-xl rounded-3xl p-8 text-center space-y-4">
            <Lock className="mx-auto h-10 w-10 text-[#2553EB]" />
            <h2 className="text-xl font-bold text-[#0F1D4A]">الجلسة الحية: بانتظار فتح المحطة من المدرّبة</h2>
            <p className="text-sm text-[#526591]">
              المرحلة المفتوحة حاليًا هي: <strong>{STAGE_META[bundle.school.active_stage].title}</strong>
            </p>
            <button
              type="button"
              onClick={() => navigateStage(bundle.school.active_stage)}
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
                    if (local && !storeLocally(draftKey, JSON.stringify({...local, revision: conflict.products[stage as StationKey]?.revision ?? 0}))) {
                      showToast('تعذّر حفظ النسخة المحلية. احتفظي بنسخة من إجابتكِ قبل المتابعة.');
                      return;
                    }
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
                  <div className="relative flex w-full items-end min-h-44 sm:min-h-52">
                    <img
                      src="/media/hero-poster.jpg"
                      alt="الافتتاح والتهيئة"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0F1D4A]/85 via-[#0F1D4A]/60 to-[#0F1D4A]/35" />
                    <div className="relative w-full flex items-end gap-3 p-4 sm:p-5 text-white">
                      <img
                        src="/media/guide-maram.jpg"
                        alt="أ. مرام"
                        className="h-14 w-14 shrink-0 rounded-full border-2 border-white object-cover shadow-lg"
                      />
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#10234F]/70 px-2.5 py-0.5 text-[11px] font-bold backdrop-blur-md">
                          الافتتاح والتهيئة{school.duration_minutes === 45 ? ' • ٣ دقائق' : ''}
                        </span>
                        <h2 className="mt-1 break-words text-xl sm:text-3xl font-bold">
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
                        disabled={!bundle.participant.warmup_challenge || isNextLockedByLive || syncStatus === 'saving'}
                        onClick={() => navigateStage('pre')}
                        className="bousla-primary min-h-[50px] gap-2 px-8 py-3 text-base"
                      >
                        <span>{isNextLockedByLive ? 'بانتظار فتح القياس القبلي' : 'الانتقال إلى القياس القبلي'}</span>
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
                  const saved = await saveStation('week_plan', data);
                  if (!firstIncomplete(saved) && saved.school.mode === 'live' &&
                      saved.school.active_stage !== 'certificate' && !saved.certificate) {
                    waitingForClose.current = true;
                    showToast('حُفظت خطتك. بانتظار فتح المدرّبة للختام.');
                    return;
                  }
                  navigateStage('certificate', saved);
                }}
                onSubmitFollowup={async (payload) => {
                  await applySave(async () => (await api.submitFollowup(bundle.participant.recovery_token, payload)).bundle);
                }}
              />
            )}

            {/* STAGE 9: CERTIFICATE */}
            {stage === 'certificate' && !missing && (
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

      {/* Fixed Bottom Touch-Friendly Navigation Bar */}
      <nav
        aria-label="التنقل بين محطات الورشة"
        className="no-print fixed bottom-[calc(.75rem+env(safe-area-inset-bottom))] right-3 left-[4.75rem] z-40 mx-auto max-w-3xl sm:inset-x-3"
      >
        <div className="studio-card flex items-center justify-between gap-2 rounded-2xl px-3 py-2 max-[380px]:grid max-[380px]:grid-cols-[1fr_auto_1fr] max-[380px]:gap-1 max-[380px]:px-1.5 sm:px-4 sm:py-2.5 shadow-xl shadow-[#0F1D4A]/12">
          <button
            type="button"
            disabled={syncStatus === 'saving'}
            onClick={() => {
              if (!prevStage) showOpening();
              else {
                soundEngine.playTick();
                navigateStage(isLiveLockedAhead ? bundle.school.active_stage : prevStage);
              }
            }}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[#DCE5F2] bg-white px-1.5 min-[381px]:px-3 sm:px-4 text-xs sm:text-sm font-bold text-[#0F1D4A] transition hover:border-[#2553EB] hover:text-[#2553EB] disabled:opacity-40 disabled:pointer-events-none"
          >
            <ArrowRight className="h-4 w-4 shrink-0 min-[381px]:block hidden" />
            <span>{!prevStage ? 'الافتتاحية' : isLiveLockedAhead ? 'للجلسة' : 'السابق'}</span>
          </button>

          <div className="min-w-0 flex-1 text-center px-1">
            <p className="hidden truncate text-xs font-extrabold text-[#0F1D4A] min-[400px]:block sm:text-sm">
              {STAGE_META[stage].title}
            </p>
            <p className="whitespace-nowrap text-xs font-bold text-[#0F766E]">
              <span className="hidden min-[400px]:inline">الإنجاز {completionPct}٪ ({completedStages.length}/{ACTIVITY_STAGES.length})</span>
              <span className="min-[400px]:hidden"><span className="sr-only">الخطوات المكتملة </span><bdi dir="ltr">{completedStages.length}/{ACTIVITY_STAGES.length}</bdi></span>
            </p>
          </div>

          <button
            type="button"
            disabled={isNextLockedByLive || syncStatus === 'saving' || (stage !== 'certificate' && !completedStages.includes(stage))}
            onClick={() => {
              if (nextStage) {
                soundEngine.playTick();
                navigateStage(nextStage);
              } else {
                showOpening();
              }
            }}
            className="bousla-primary min-h-11 gap-1.5 px-3.5 text-xs max-[380px]:px-1 sm:px-5 sm:text-sm"
          >
            <span>{!nextStage ? 'الافتتاحية' : isNextLockedByLive ? 'بانتظار المدرّبة' : nextStage === 'certificate' && missing && completedStages.includes(stage) ? 'إكمال المتبقي' : 'التالي'}</span>
            {isNextLockedByLive ? <Lock className="h-3.5 w-3.5 shrink-0 max-[380px]:hidden" /> : <ArrowLeft className="h-4 w-4 shrink-0 max-[380px]:hidden" />}
          </button>
        </div>
      </nav>

      <BouslaAIFloating stage={stage} lifted />
    </div>
  );
};
