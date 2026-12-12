import React, { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { introState, lobbyState, portalView } from '../lib/navigation';
import { motion } from 'framer-motion';
import { Compass, Layers, Clock, CheckSquare, Check, ArrowLeft, RotateCcw, KeyRound, Lock, Sparkles } from 'lucide-react';
const Compass3D = lazy(() => import('../components/Compass3D').then(m => ({ default: m.Compass3D })));
import { SunlitVideoCurtain } from '../components/SunlitVideoCurtain';
import { AmbientStageBg } from '../components/AmbientStageBg';
import { SpotlightCard } from '../components/SpotlightCard';
import { BouslaAIFloating } from '../components/BouslaAIFloating';
import { PublicPlatformFooter } from '../components/PublicPlatformFooter';
import { api } from '../lib/api';
import { soundEngine } from '../lib/sound';
import './LandingPage.css';

const STATIONS_SHOWCASE = [
  {
    num: '١',
    key: 'goal' as const,
    title: 'حددي الوجهة',
    icon: Compass,
    image: '/media/scene-goal-720.webp',
    badge: 'هدف الدرس ودليل التحقق',
    desc: 'تكتبين ما ستفعله الطالبة بنهاية الدرس، وتختارين دليلًا تلاحظينه لتتحققي من تحقق الهدف.',
  },
  {
    num: '٢',
    key: 'priority' as const,
    title: 'اختاري الأولويات',
    icon: Layers,
    image: '/media/scene-priority-720.webp',
    badge: 'ترتيب مهام الحصة',
    desc: 'عندما يضيق وقت الحصة، تقررين أي المهام تنفذين الآن، وأيها تختصرين أو تؤجلين.',
  },
  {
    num: '٣',
    key: 'time' as const,
    title: 'صممي زمن الحصة',
    icon: Clock,
    image: '/media/scene-time-720.webp',
    badge: 'خطة لزمن الحصة',
    desc: 'توزعين دقائق الحصة بين أنشطتها، ثم تعدّلين التوزيع بعد طارئ يستهلك جزءًا من الوقت.',
  },
  {
    num: '٤',
    key: 'classroom' as const,
    title: 'اتخذي القرار',
    icon: CheckSquare,
    image: '/media/scene-classroom-calm-720.webp',
    badge: 'استجابة فورية وروتين وقائي',
    desc: 'تختارين استجابة لموقف صفي، ثم تكتبين الجملة التي ستستخدمينها وخطوات روتين يساعد الصف في الانتقال إلى النشاط.',
  },
];

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [activeStation, setActiveStation] = useState<'goal' | 'priority' | 'time' | 'classroom'>('goal');
  const location = useLocation();
  const [seen] = useState(() => {
    try { return Boolean(sessionStorage.getItem('bousla_public_intro_seen')); }
    catch { return false; }
  });
  const showIntro = portalView(location.search, location.hash, location.state, seen) === 'intro';
  const lobbyTitle = useRef<HTMLHeadingElement>(null);
  const preview = useRef<HTMLElement>(null);
  const request = useRef(0);

  useLayoutEffect(() => {
    // A late response to a code must not pull the user away from a different screen.
    setChecking(false);
    if (location.hash === '#stations' && !showIntro) {
      const stations = document.getElementById('stations');
      stations?.scrollIntoView({ block: 'start', behavior: 'instant' });
      stations?.focus({ preventScroll: true });
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (!showIntro) lobbyTitle.current?.focus({ preventScroll: true });
    }
    if (!showIntro) {
      try { sessionStorage.setItem('bousla_public_intro_seen', '1'); } catch { /* History is sufficient. */ }
    }
    return () => { request.current++; };
  }, [location.key, showIntro]);

  function enterLobby() {
    const params = new URLSearchParams(location.search);
    params.delete('intro');
    navigate({ pathname: '/', search: params.toString() }, { state: lobbyState });
  }

  function replayIntro() {
    navigate('/', { state: introState });
  }

  const selectedShowcase = STATIONS_SHOWCASE.find((s) => s.key === activeStation) || STATIONS_SHOWCASE[0];

  function openStationPreview(key: typeof activeStation) {
    setActiveStation(key);
    const panel = preview.current;
    if (!panel) return;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim();
    if (!cleaned || checking) return;
    const id = ++request.current;
    setChecking(true);
    setError('');
    try {
      const res = await api.getSchool(cleaned);
      if (id !== request.current) return;
      soundEngine.playSuccess();
      navigate(`/s/${res.school.slug}`, { state: { skipCurtain: true } });
    } catch (err: any) {
      if (id !== request.current) return;
      soundEngine.playAlert();
      setError(err?.message || 'رمز المدرسة غير صحيح، يرجى التأكد من المدرّبة.');
    } finally {
      if (id === request.current) setChecking(false);
    }
  };

  if (showIntro) {
    return (
      <>
        <SunlitVideoCurtain
          title="البوصلة التربوية"
          subtitle="أسرار إدارة الوقت والصف"
          isDemo={false}
          durationMinutes={45}
          onEnter={enterLobby}
        />
        <PublicPlatformFooter flushTop />
      </>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col text-[#0F1D4A]">
      <AmbientStageBg stage="warmup" />

      {/* Top Sunlit Glass Navbar */}
      <header className="sticky top-0 z-40 border-b border-[#DCE5F2] bg-white/88 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3.5">
          <button type="button" onClick={replayIntro} aria-label="البوصلة التربوية، العودة إلى الافتتاحية" title="العودة إلى الافتتاحية" className="bousla-home flex min-h-11 min-w-0 items-center gap-1.5 sm:gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br sm:h-10 sm:w-10 from-[#2553EB] to-[#0D9488] text-white shadow-sm">
              <Compass className="h-5 w-5" />
            </span>
            <span className="text-xs min-[370px]:text-sm font-bold text-[#0F1D4A] sm:text-lg">البوصلة التربوية</span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-bold text-[#4B5D8A]">
            <button
              type="button"
              onClick={replayIntro}
              className="inline-flex items-center gap-1.5 text-[#2553EB] hover:underline"
            >
              <RotateCcw className="h-4 w-4" />
              <span>العودة إلى الافتتاحية</span>
            </button>
            <Link to="/#stations" state={lobbyState} className="hover:text-[#2553EB] transition">
              معاينة المحطات
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/presenter"
              className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-[#2553EB] bg-white px-2 py-2 text-xs sm:px-4 sm:text-sm font-bold text-[#2553EB] transition hover:bg-[#2553EB] hover:text-white"
            >
              لوحة المدرّبة
            </Link>
            <Link
              to="/owner"
              aria-label="إدارة المنصة"
              title="إدارة المنصة"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#DCE5F2] bg-white/80 text-[#4B5D8A] transition hover:border-[#2553EB] hover:text-[#2553EB]"
            >
              <Lock className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Hero */}
      <main className="mx-auto flex-1 w-full max-w-6xl px-4 py-8 sm:py-10 space-y-12">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-5"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-[#0D9488]/25 bg-[#F0FDFA] px-3.5 py-1.5 text-xs font-bold text-[#0F766E]">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <span>ورشة للمعلمات · ٤٥ دقيقة</span>
              </div>

              <h1 ref={lobbyTitle} tabIndex={-1} className="text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.4] tracking-tight text-[#0F1D4A]">
                البوصلة التربوية
                <span className="mt-2 block text-2xl sm:text-3xl font-bold text-[#2553EB]">
                  أسرار إدارة الوقت والصف
                </span>
              </h1>

              <p className="text-base sm:text-lg leading-relaxed text-[#4B5D8A]">
                اختاري درسًا من حصصكِ القادمة، وحددي هدفه، ووزّعي وقته، وجرّبي استجابة لموقف صفي.
                في نهاية الورشة تجمعين قراراتكِ في خطة قابلة للطباعة باسم <strong>«بوصلة حصتي»</strong>.
              </p>

              {/* School code entry */}
              <label htmlFor="school-code" className="block text-sm font-bold">رمز المدرسة</label>
              <form onSubmit={handleJoinByCode} className="studio-card rounded-2xl p-3 flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <KeyRound className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C90B8]" />
                  <input
                    type="text" disabled={checking}
                    id="school-code" autoCapitalize="characters" spellCheck={false} maxLength={100}
                    aria-invalid={Boolean(error)} aria-describedby={error ? "join-error" : undefined}
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(e.target.value);
                      setError('');
                    }}
                    placeholder="اكتبي الرمز الذي أرسلته المدرّبة"
                    className="luxury-input min-h-[48px] w-full rounded-xl pr-10 pl-3 text-sm font-semibold"
                  />
                </div>
                <button
                  type="submit"
                  disabled={checking || !joinCode.trim()}
                  className="bousla-primary inline-flex min-h-[48px] items-center justify-center gap-2 px-6 text-sm font-bold"
                >
                  <span>{checking ? 'جارٍ الدخول...' : 'دخول الورشة'}</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>
              </form>
              {error && <p role="alert" id="join-error" className="text-xs font-bold text-rose-600">{error}</p>}

            </motion.div>
            <div className="mt-5 flex flex-wrap items-center gap-2 text-sm text-[#526591]">
              <Link to="/s/demo" state={{ skipCurtain: true }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#C9D8F2] bg-white px-4 font-bold text-[#2449AF] transition hover:border-[#2553EB] hover:bg-[#EBF3FF]">
                جرّبي الورشة ببيانات تجريبية <ArrowLeft className="h-4 w-4" />
              </Link>
              <div className="landing-guide"><BouslaAIFloating stage="landing" /></div>
            </div>
          </div>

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
              <div className="relative z-10 mb-2 flex items-center justify-between text-[11px] font-bold text-amber-200/90">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-white/10 px-3 py-1">
                  <Sparkles className="h-3 w-3 text-amber-300" />
                  <span>بوصلة المحطات</span>
                </span>
                <span className="text-sky-100">اختاري محطة لمعاينة نشاطها</span>
              </div>
              <div className="relative z-10">
                <Suspense fallback={<div className="grid h-[360px] place-items-center text-sky-100 sm:h-[430px]" role="status">جارٍ تحميل البوصلة…</div>}>
                  <Compass3D activeStation={activeStation} onSelectStation={openStationPreview} />
                </Suspense>
              </div>
            </div>
          </div>
        </div>

        <section id="stations" tabIndex={-1} className="scroll-mt-24 border-t border-[#DCE5F2] pt-8 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F1D4A]">ماذا ستنجزين في كل محطة؟</h2>
          </div>

          <div className="grid gap-5 lg:grid-cols-12 items-stretch">
            <div className="grid grid-cols-2 gap-2.5 lg:col-span-5 lg:grid-cols-1 lg:gap-3">
              {STATIONS_SHOWCASE.map((step) => {
                const Icon = step.icon;
                const isSelected = activeStation === step.key;
                return (
                  <SpotlightCard
                    key={step.num}
                    accent={isSelected ? 'cobalt' : 'cyan'}
                    enableTilt={false}
                    surface="custom"
                    className={`rounded-2xl border shadow-sm transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#2553EB] ${
                      isSelected
                        ? 'border-[#2553EB] bg-[#F0F5FF] ring-1 ring-[#2553EB]'
                        : 'border-[#C9D8EF] bg-white hover:border-[#7796D3]'
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      aria-controls="station-preview"
                      onClick={() => {
                        soundEngine.playTick();
                        setActiveStation(step.key);
                      }}
                      className="flex min-h-[76px] w-full items-center gap-2 p-2 text-right min-[420px]:p-3 sm:gap-3 lg:p-4"
                    >
                      <span
                        className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl transition min-[360px]:flex ${
                          isSelected
                            ? 'bg-gradient-to-br from-[#0B1636] to-[#2553EB] text-amber-300 shadow-md'
                            : 'bg-[#EBF3FF] text-[#2553EB]'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-[#0F766E]">المحطة {step.num}{isSelected && <Check aria-hidden="true" className="h-3.5 w-3.5 text-[#2449AF]" />}</span>
                        <span className="block text-sm leading-snug font-bold text-[#0F1D4A] sm:text-base">{step.title}</span>
                      </div>
                    </button>
                  </SpotlightCard>
                );
              })}
            </div>

            <article
              ref={preview}
              id="station-preview"
              tabIndex={-1}
              aria-labelledby="station-preview-title"
              className="lg:col-span-7 scroll-mt-24 overflow-hidden rounded-3xl border border-[#223D64] bg-gradient-to-br from-[#0B1636] via-[#132961] to-[#0D3D4E] text-white shadow-lg flex flex-col"
            >
              <div className="relative h-40 sm:h-52 lg:h-56 overflow-hidden">
                <img
                  src={selectedShowcase.image}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </div>
              <div aria-live="polite" aria-atomic="true" className="order-first space-y-2 p-5 sm:p-6 lg:order-last lg:flex-1">
                <p className="text-xs font-bold text-teal-200">المحطة {selectedShowcase.num} · {selectedShowcase.badge}</p>
                <h3 id="station-preview-title" className="text-xl sm:text-2xl font-bold text-white">
                  {selectedShowcase.title}
                </h3>
                <p className="text-sm sm:text-base leading-relaxed text-sky-100/90">{selectedShowcase.desc}</p>
              </div>
            </article>
          </div>
        </section>
      </main>

      <PublicPlatformFooter />

    </div>
  );
};
