import React, { useEffect, useRef, useState } from 'react';
import { STAGE_META, STAGE_ORDER } from '../../shared/workshopContent';
import { ACTIVITY_STAGES } from '../../shared/workshopProgress';
import { computeCompletionProgress } from '../../shared/analytics';
import type { WorkshopStage } from '../../shared/types';
import { Volume2, VolumeX, Check, Map, ChevronDown, AlertCircle } from 'lucide-react';
import { soundEngine } from '../lib/sound';

interface MiniCompassProgressProps {
  currentStage: WorkshopStage;
  completedStages: WorkshopStage[];
  issued?: boolean;
  onPreviousFiles?: () => void;
  onNavigate?: (stage: WorkshopStage) => void;
  onReplayCurtain: () => void;
  liveStage?: WorkshopStage;
  syncStatus?: 'idle' | 'saving' | 'saved' | 'local' | 'temporary' | 'error';
  schoolName?: string;
}

export const MiniCompassProgress: React.FC<MiniCompassProgressProps> = ({
  currentStage,
  completedStages,
  issued,
  onPreviousFiles,
  onNavigate,
  onReplayCurtain,
  liveStage,
  syncStatus = 'idle',
  schoolName,
}) => {
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [mapOpen, setMapOpen] = useState(false);

  const headerRef = useRef<HTMLElement>(null);
  const mapButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { setMapOpen(false); }, [currentStage]);

  useEffect(() => {
    if (!mapOpen) return;
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !headerRef.current?.contains(event.target)) setMapOpen(false);
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMapOpen(false);
        mapButton.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('focusin', dismissOutside);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, [mapOpen]);

  const progress = computeCompletionProgress(completedStages, currentStage, ACTIVITY_STAGES);
  const needleAngle = STAGE_META[currentStage]?.angle || 0;
  const showNextUnfinishedHint =
    !liveStage &&
    Boolean(progress.firstUnfinishedStage) &&
    progress.firstUnfinishedStage !== currentStage &&
    progress.positionIndex > STAGE_ORDER.indexOf(progress.firstUnfinishedStage!);

  const syncBadge = {
    idle: null,
    saving: { text: 'جارٍ الحفظ...', cls: 'bg-blue-50 text-[#2553EB] border-blue-200' },
    saved: { text: 'تم الحفظ ✓', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    local: { text: 'مسودة على هذا الجهاز', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
    temporary: { text: 'مسودة مؤقتة حتى إغلاق الصفحة أو تحديثها', cls: 'bg-amber-50 text-amber-900 border-amber-200' },
    error: { text: 'تعذّر الحفظ', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  }[syncStatus];

  return (
    <>
      <header ref={headerRef} className={`no-print sticky top-2.5 z-40 mx-auto w-full max-w-5xl px-3 sm:px-4 ${syncBadge ? 'mb-5 md:mb-0' : ''}`}>
        <div className="studio-card relative flex items-center justify-between gap-2 sm:gap-3 rounded-2xl px-3 sm:px-4 py-2.5">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <button type="button" onClick={onReplayCurtain} disabled={syncStatus === 'saving'}
            aria-label="البوصلة التربوية، العودة إلى افتتاحية الورشة" title="العودة إلى افتتاحية الورشة"
            className="bousla-home flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border border-[#C8DBEF] bg-gradient-to-br from-white to-[#EDF4FF] text-xs font-bold text-[#1749B3] sm:px-3">
            <svg
              aria-hidden="true" viewBox="0 0 40 40"
              className="h-7 w-7 transition-transform duration-700 ease-out"
              style={{ transform: `rotate(${needleAngle}deg)` }}
            >
              <polygon points="20,4 24,20 20,17 16,20" fill="#2553EB" />
              <polygon points="20,36 24,20 20,23 16,20" fill="#0D9488" />
              <circle cx="20" cy="20" r="3" fill="#0F1D4A" />
            </svg>
            <span className="hidden sm:inline">الافتتاحية</span>
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 max-[380px]:gap-1">
              <span className="rounded-md bg-[#EBF3FF] px-2 py-0.5 text-[11px] font-bold text-[#2553EB]">
                {currentStage === 'certificate' ? 'اكتملت الورشة' : `الخطوة ${progress.positionNumber} من ${progress.totalStages}`}
              </span>
              <span
                data-testid="true-completion-badge"
                className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                  progress.isFullyComplete
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-[#F0FDFA] text-[#0F766E]'
                }`}
              >
                {progress.completionPercent}٪ مكتمل ({progress.completedCount}/{progress.totalStages})
              </span>
              <span className="min-w-0 truncate text-sm font-bold text-[#0F1D4A] max-[380px]:text-xs">
                <span className="sm:hidden">{STAGE_META[currentStage].shortTitle}</span>
                <span className="hidden sm:inline">{STAGE_META[currentStage].title}</span>
              </span>
            </div>
            {schoolName && <p className="truncate text-[11px] font-medium text-[#526591]">{schoolName}</p>}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {syncBadge && (
            <span className={`hidden md:inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-bold ${syncBadge.cls}`}>
              {syncBadge.text}
            </span>
          )}

          <button
            type="button"
            disabled={syncStatus === 'saving'} ref={mapButton} aria-label="خريطة الرحلة" aria-expanded={mapOpen} aria-controls={mapOpen ? 'journey-map' : undefined}
            onClick={() => setMapOpen((v) => !v)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-[#DCE5F2] bg-[#F8FBFF] px-2 sm:px-3 text-xs font-bold text-[#0F1D4A] transition hover:border-[#2553EB] hover:text-[#2553EB]"
          >
            <Map className="h-3.5 w-3.5 text-[#2553EB]" />
            <span className="hidden sm:inline">خريطة الرحلة</span>
            <ChevronDown className={`hidden min-[381px]:inline-block h-3.5 w-3.5 transition-transform ${mapOpen ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setMuted(soundEngine.toggleMute())}
            aria-label={muted ? 'تشغيل المؤثرات الصوتية' : 'كتم المؤثرات الصوتية'}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE5F2] bg-white text-[#4B5D8A] transition hover:border-[#2553EB] hover:text-[#2553EB]"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {syncBadge && !mapOpen && <span role="status" className={`absolute top-full right-1 mt-1 rounded-md border px-2 py-0.5 text-[10px] font-bold md:hidden ${syncBadge.cls}`}>{syncBadge.text}</span>}
        {/* True Completion Progress Line (NOT viewing position!) */}
        <div className="absolute inset-x-3 bottom-0 h-[3px] overflow-hidden rounded-full bg-[#E6EFFC]">
          <div
            className="h-full bg-gradient-to-l from-[#2553EB] to-[#0D9488] transition-all duration-500 ease-out"
            style={{ width: `${progress.completionPercent}%` }}
          />
        </div>

        {mapOpen && (
          <div id="journey-map" className="absolute left-0 sm:left-3 top-[calc(100%+8px)] z-50 max-h-[min(70dvh,calc(100dvh-10rem))] overflow-y-auto w-72 max-w-full rounded-2xl border border-[#DCE5F2] bg-white/98 p-3 shadow-2xl backdrop-blur-xl">
            {syncBadge && <span className={`mb-2 block rounded-md border px-2 py-1 text-[11px] md:hidden ${syncBadge.cls}`}>{syncBadge.text}</span>}
            <p className="px-2 pb-2 text-xs font-bold text-[#526591]">
              الإنجاز الفعلي: {progress.completionPercent}٪ مكتمل ({progress.completedCount} من {progress.totalStages})
            </p>
            <div className="space-y-1">
              {STAGE_ORDER.map((stage, idx) => {
                if (stage === 'certificate' && !progress.isFullyComplete) return null;
                const isCurrent = stage === currentStage;
                const isDone = stage === 'certificate' ? issued : completedStages.includes(stage);
                const canClick = Boolean(onNavigate) && (!liveStage || idx <= STAGE_ORDER.indexOf(liveStage) || (stage === 'certificate' && issued));
                return (
                  <button
                    key={stage}
                    type="button"
                    disabled={!canClick || syncStatus === 'saving'}
                    aria-current={isCurrent ? 'step' : undefined}
                    onClick={() => {
                      if (canClick) {
                        soundEngine.playTick();
                        mapButton.current?.focus({ preventScroll: true });
                        onNavigate?.(stage);
                        setMapOpen(false);
                      }
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-right text-xs font-bold transition ${
                      isCurrent
                        ? 'bg-[#2553EB] text-white'
                        : isDone
                        ? 'bg-[#F0FDFA] text-[#0D9488] hover:bg-[#0D9488]/15'
                        : 'text-[#4B5D8A] hover:bg-[#F4F8FF]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {stage !== 'certificate' && <span className="opacity-75">{idx + 1}.</span>}
                      <span>{STAGE_META[stage].title}</span>
                    </span>
                    {isDone && !isCurrent && <Check className="h-3.5 w-3.5" />}
                  </button>
                );
              })}
              {onPreviousFiles && (
                <button type="button"
                  className="mt-2 w-full rounded-xl border border-teal-200 bg-teal-50 px-2 py-3 text-sm font-bold text-teal-900"
                  onClick={() => { mapButton.current?.focus({ preventScroll: true }); setMapOpen(false); onPreviousFiles(); }}>
                  تنزيل شهادة سابقة
                </button>
              )}
            </div>
          </div>
        )}
        </div>
      </header>

      {/* Non-sticky Guidance Pill when participant jumped ahead (zero sticky bloat or clipping gap!) */}
      {showNextUnfinishedHint && progress.firstUnfinishedStage && (
        <div className="no-print mx-auto mt-5 w-full max-w-5xl px-3 sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/95 px-3.5 py-2 text-xs font-bold text-amber-950 shadow-xs">
            <span className="inline-flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                أكملتِ {progress.completedCount} من {progress.totalStages} متطلبات ({progress.completionPercent}٪). أول
                متطلب متبقٍّ: {STAGE_META[progress.firstUnfinishedStage].title}
              </span>
            </span>
            <button
              type="button"
              onClick={() => onNavigate?.(progress.firstUnfinishedStage!)}
              className="min-h-10 rounded-xl bg-[#874212] px-3 py-1.5 text-white hover:bg-amber-900"
            >
              الانتقال إلى أول خطوة ناقصة
            </button>
          </div>
        </div>
      )}
    </>
  );
};
