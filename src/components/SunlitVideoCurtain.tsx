import { HomeLink } from './HomeLink';
import { durationLabel } from '../../shared/durationLabel';
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Sparkles,
  ArrowLeft,
  Compass,
  Layers,
  Clock,
  Award,
  Lock,
  UserCog,
} from 'lucide-react';
import { soundEngine } from '../lib/sound';
import { MaramWelcome } from './MaramWelcome';

interface SunlitVideoCurtainProps {
  title: string;
  subtitle: string;
  schoolName?: string;
  schoolSlug?: string;
  presenterLabel?: string;
  principalName?: string;
  sessionDate?: string;
  sessionMode?: 'open' | 'live';
  durationMinutes?: number;
  isDemo?: boolean;
  returningName?: string;
  onEnter: () => void;
}

export const SunlitVideoCurtain: React.FC<SunlitVideoCurtainProps> = ({
  title,
  subtitle,
  schoolName,
  schoolSlug,
  presenterLabel,
  principalName,
  sessionDate,
  sessionMode = 'open',
  durationMinutes = 45,
  isDemo = false,
  returningName,
  onEnter,
}) => {
  const reduceMotion = useReducedMotion();
  const [exiting, setExiting] = useState(false);
  const exitTimer = useRef<number | undefined>(undefined);
  const presenterPath = schoolSlug ? `/presenter/${schoolSlug}` : '/presenter';
  useEffect(() => () => window.clearTimeout(exitTimer.current), []);

  const handleEnter = () => {
    if (exiting) return;
    soundEngine.playSuccess();
    if (reduceMotion) {
      onEnter();
      return;
    }
    setExiting(true);
    exitTimer.current = window.setTimeout(onEnter, 420);
  };

  return (
    <motion.section
      initial={{ opacity: 1 }}
      animate={exiting ? { opacity: 0, scale: 0.99 } : { opacity: 1, scale: 1 }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      className="relative min-h-screen w-full overflow-hidden flex flex-col justify-between bg-[#EDF4FF] text-[#0F1D4A]"
    >
      <div className="absolute inset-0 z-0">
        <img
          src="/media/hero-poster-1344.webp"
          srcSet="/media/hero-poster-360.webp 360w, /media/hero-poster-720.webp 720w, /media/hero-poster-1344.webp 1344w"
          sizes="(max-aspect-ratio: 16/9) 178vh, 100vw"
          alt=""
          fetchPriority="high"
          className="h-full w-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(to right, rgba(247,250,255,0.97) 0%, rgba(247,250,255,0.88) 40%, rgba(237,246,251,0.48) 68%, rgba(237,246,251,0.50) 100%)',
          }}
        />
      </div>

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-3 sm:px-5 pt-4 sm:pt-5">
        <HomeLink aria-label={schoolName ? schoolName + '، العودة إلى الصفحة الرئيسية' : 'البوصلة التربوية، دخول الصفحة الرئيسية'} className="flex min-w-0 min-h-11 items-center gap-1.5 sm:gap-2.5 rounded-3xl border border-white/90 bg-white/92 px-2 sm:px-4 py-2 shadow-xl shadow-[#0F1D4A]/10 backdrop-blur-2xl max-w-full">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0B1636] via-[#2553EB] to-[#0D9488] text-white shadow-md">
            <Compass className="h-5 w-5" />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="break-words text-xs sm:text-sm font-extrabold text-[#0F1D4A]">
              {schoolName || <><span className="sm:hidden">البوصلة التربوية</span><span className="hidden sm:inline">منصة البوصلة التربوية التفاعلية</span></>}
            </p>
            {schoolSlug && <p className="text-[11px] font-bold text-[#2553EB]">الصفحة الرئيسية</p>}
          </div>
        </HomeLink>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            to={presenterPath}
            className="bousla-toolbar-control border-[#2553EB]/35 text-[#2553EB] max-[380px]:px-2"
          >
            <UserCog className="hidden min-[381px]:block h-3.5 w-3.5 shrink-0" />
            <span>دخول المدرّبة</span>
          </Link>

          {!schoolSlug && (
            <Link
              to="/owner"
              aria-label="إدارة المنصة"
              title="إدارة المنصة"
              className="bousla-toolbar-control w-11 px-0"
            >
              <Lock className="h-4 w-4" />
            </Link>
          )}

        </div>
      </header>

      <div className="maram-intro-layout">
        <MaramWelcome key={schoolSlug || 'public'} />
        <div className="maram-intro-copy flex flex-col items-start gap-3 text-right sm:gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2553EB]/25 bg-white/92 px-3.5 py-1.5 text-xs font-bold text-[#2553EB] shadow-sm">
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              <span>
                {isDemo ? 'نسخة تجريبية للمعاينة' : schoolSlug ? `ورشة تفاعلية • ${durationLabel(durationMinutes)}` : 'ورشة تفاعلية للمعلمات'}
              </span>
            </span>
            {schoolSlug && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0D9488]/30 bg-[#F0FDFA]/95 px-3 py-1.5 text-xs font-bold text-[#0F665F]">
                <span>{sessionMode === 'live' ? 'جلسة حية موجهة' : 'جلسة مفتوحة للانضمام'}</span>
                {sessionDate ? ` • ${sessionDate}` : ''}
              </span>
            )}
          </div>

          <div className="space-y-2">
            <h1 tabIndex={-1} className="text-4xl sm:text-6xl lg:text-7xl font-extrabold leading-[1.1] tracking-tight bg-gradient-to-l from-[#0B1636] via-[#1D4ED8] to-[#0D9488] bg-clip-text text-transparent drop-shadow-xs">
              {title}
            </h1>
            <div
              aria-hidden="true"
              className="mx-auto min-[801px]:mr-0 h-1.5 w-36 sm:w-48 rounded-full bg-gradient-to-l from-amber-400 via-[#2553EB] to-[#0D9488] shadow-[0_0_16px_rgba(245,158,11,0.45)]"
            />
          </div>

          <p className="text-xl sm:text-3xl font-bold text-[#2553EB]">{subtitle}</p>

          <p className="maram-summary max-w-xl text-sm sm:text-lg leading-relaxed text-[#334675] font-medium">
            اختاري هدف الدرس، ووزّعي زمنه، وجرّبي استجابةً لموقف صفّي. تخرجين من الورشة بخطّتكِ{' '}
            <strong className="text-[#0F1D4A]">«بوصلة حصتي»</strong> لتطبّقيها في حصتكِ القادمة.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={exiting}
              onClick={handleEnter}
              className="bousla-primary bousla-shimmer-btn group relative min-h-[54px] max-w-full gap-3 overflow-hidden px-5 sm:px-8 text-base sm:text-lg"
            >
              <span className="relative z-10 min-w-0 whitespace-normal break-words">
                {returningName
                  ? `استكملي رحلتك أ. ${returningName.replace(/^أ\.\s*/, '')}`
                  : schoolSlug
                  ? 'انضمّي إلى الورشة الآن'
                  : 'ابدئي الورشة التفاعلية'}
              </span>
              <ArrowLeft className="relative z-10 h-5 w-5 shrink-0 transition-transform duration-300 group-hover:-translate-x-1.5" />
            </button>
          </div>

          {(presenterLabel || principalName) && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 pt-1 text-xs sm:text-sm font-bold text-[#334675]">
              {presenterLabel && <span>{presenterLabel}</span>}
              {principalName && <span>مديرة المدرسة · {isDemo ? '' : 'أ. '}{principalName.replace(/^أ\.\s*/, '')}</span>}
            </div>
          )}
        </div>
      </div>

      <footer className="relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-5 pb-5">
        <div className="grid grid-cols-3 gap-2 sm:gap-4 rounded-2xl border border-white/90 bg-white/88 p-3 sm:p-3.5 shadow-lg backdrop-blur-xl text-center">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5 text-[11px] sm:text-sm font-bold text-[#0F1D4A]">
            <Layers className="h-4 w-4 text-[#2553EB] shrink-0" />
            <span>٤ محطات تطبيقية</span>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5 text-[11px] sm:text-sm font-bold text-[#0F1D4A] border-x border-[#DCE5F2] px-2">
            <Clock className="h-4 w-4 text-[#0D9488] shrink-0" />
            <span>بوصلة AI مرافقة</span>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5 text-[11px] sm:text-sm font-bold text-[#0F1D4A]">
            <Award className="h-4 w-4 text-amber-500 shrink-0" />
            <span>خطة «بوصلة حصتي»</span>
          </div>
        </div>
      </footer>
    </motion.section>
  );
};
