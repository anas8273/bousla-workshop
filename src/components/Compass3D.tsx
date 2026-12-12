import { motionPaused } from '../lib/motionPreference';
import React, { useEffect, useRef, useState } from 'react';
import { Target, Layers, Clock, MessageSquare } from 'lucide-react';
import { soundEngine } from '../lib/sound';

export interface Compass3DProps {
  activeStation?: 'goal' | 'priority' | 'time' | 'classroom' | null;
  onSelectStation?: (station: 'goal' | 'priority' | 'time' | 'classroom') => void;
  compact?: boolean;
}

const STATION_NODES = [
  {
    key: 'priority' as const,
    label: 'أولويات',
    sub: 'فرز ذكي',
    angleDeg: -42,
    posClass: 'top-2 right-2 sm:top-4 sm:right-4',
    icon: Layers,
    accent: 'from-[#2553EB] to-[#0D9488]',
  },
  {
    key: 'goal' as const,
    label: 'هدف واضح',
    sub: 'دليل تعلم',
    angleDeg: 42,
    posClass: 'top-2 left-2 sm:top-4 sm:left-4',
    icon: Target,
    accent: 'from-[#2553EB] to-[#38BDF8]',
  },
  {
    key: 'classroom' as const,
    label: 'إدارة الصف',
    sub: 'روتين وقائي',
    angleDeg: -135,
    posClass: 'bottom-2 right-2 sm:bottom-6 sm:right-4',
    icon: MessageSquare,
    accent: 'from-[#0D9488] to-[#2553EB]',
  },
  {
    key: 'time' as const,
    label: 'زمن الحصة',
    sub: 'توزيع مرن',
    angleDeg: 135,
    posClass: 'bottom-2 left-2 sm:bottom-6 sm:left-4',
    icon: Clock,
    accent: 'from-[#1D4ED8] to-[#0EA5E9]',
  },
];

export const Compass3D: React.FC<Compass3DProps> = ({ activeStation = null, onSelectStation, compact = false }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<'goal' | 'priority' | 'time' | 'classroom' | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const targetAngleRef = useRef<number>(-42 * (Math.PI / 180));
  const pointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const pointedStation = STATION_NODES.find((node) => node.key === (hovered || activeStation)) || STATION_NODES[0];
  useEffect(() => {
    targetAngleRef.current = (pointedStation.angleDeg * Math.PI) / 180;
  }, [pointedStation]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || motionPaused()) {
      setWebglFailed(true);
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    let context: WebGL2RenderingContext | null;
    try {
      context = canvas.getContext('webgl2', {
        alpha: true, antialias: true, powerPreference: 'high-performance',
      });
    } catch {
      context = null;
    }
    if (!context) {
      setWebglFailed(true);
      return;
    }

    let active = true;
    let disposeScene: (() => void) | undefined;
    import('./compassScene')
      .then(({ mountCompassScene }) => {
        if (active) {
          disposeScene = mountCompassScene(container, canvas, context, targetAngleRef, pointerRef);
        }
      })
      .catch(() => {
        if (active) setWebglFailed(true);
      });

    return () => {
      active = false;
      disposeScene?.();
      context.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    pointerRef.current = { x, y };
  };

  const handlePointerLeave = () => {
    pointerRef.current = { x: 0, y: 0 };
    setHovered(null);
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative mx-auto select-none ${compact ? 'h-[300px] w-full max-w-[340px]' : 'h-[360px] sm:h-[430px] w-full max-w-[520px]'}`}
    >
      {/* Animated subtle luminous energy connectors */}
      <svg
        aria-hidden="true"
        viewBox="0 0 500 420"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <path d="M 110 85 Q 190 120 230 190" fill="none" stroke="#2553EB" strokeOpacity="0.28" strokeWidth="2" className="energy-arc" />
        <path d="M 390 85 Q 310 120 270 190" fill="none" stroke="#0D9488" strokeOpacity="0.28" strokeWidth="2" className="energy-arc" />
        <path d="M 110 330 Q 190 290 230 230" fill="none" stroke="#0EA5E9" strokeOpacity="0.28" strokeWidth="2" className="energy-arc" />
        <path d="M 390 330 Q 310 290 270 230" fill="none" stroke="#0D9488" strokeOpacity="0.28" strokeWidth="2" className="energy-arc" />
      </svg>

      {/* 3D Canvas or graceful crisp SVG fallback */}
      {!webglFailed ? (
        <div ref={mountRef} className="h-full w-full" aria-hidden="true" />
      ) : (
        <div className="flex h-full w-full items-center justify-center" aria-hidden="true">
          <div className="flex h-52 w-52 items-center justify-center rounded-full border-8 border-white bg-gradient-to-br from-white to-[#E6F0FF] shadow-2xl">
            <svg viewBox="0 0 120 120" className="h-40 w-40">
              <circle cx="60" cy="60" r="54" fill="#fff" stroke="#DCE5F2" strokeWidth="3" />
              <g transform={`rotate(${-pointedStation.angleDeg} 60 60)`}>
                <polygon points="60,14 70,60 60,52 50,60" fill="#2553EB" />
                <polygon points="60,106 70,60 60,68 50,60" fill="#0D9488" />
              </g>
              <circle cx="60" cy="60" r="7" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="2" />
            </svg>
          </div>
        </div>
      )}

      {!compact &&
        STATION_NODES.map((node) => {
          const Icon = node.icon;
          const isSelected = (hovered || activeStation) === node.key;
          const cardStyle = `absolute ${node.posClass} flex items-center gap-2.5 rounded-2xl border bg-white/95 px-3 py-2 text-right shadow-lg backdrop-blur-md`;
          const label = <>
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${node.accent} text-white shadow-sm`}>
              <Icon aria-hidden="true" className="h-4 w-4" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-bold text-[#0F1D4A]">{node.label}</span>
              <span className="block text-xs font-medium text-[#526591]">{node.sub}</span>
            </span>
          </>;
          if (!onSelectStation) {
            return <span key={node.key} className={`${cardStyle} border-[#DCE5F2]`}>{label}</span>;
          }
          return (
            <button
              key={node.key}
              type="button"
              onMouseEnter={() => setHovered(node.key)}
              onMouseLeave={() => setHovered(null)}
              aria-pressed={activeStation === node.key}
              onBlur={() => setHovered(null)}
              onFocus={() => setHovered(node.key)}
              onClick={() => {
                soundEngine.playTick();
                onSelectStation(node.key);
              }}
              className={`${cardStyle} transition duration-200 focus-visible:ring-2 focus-visible:ring-[#2553EB] ${
                isSelected
                  ? 'scale-105 border-[#2553EB] shadow-[#2553EB]/20'
                  : 'border-[#DCE5F2] hover:border-[#2553EB]/50'
              }`}
            >
              {label}
            </button>
          );
        })}
    </div>
  );
};
