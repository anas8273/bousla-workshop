import { motionPaused } from '../lib/motionPreference';
import React, { useEffect, useRef } from 'react';
import type { WorkshopStage } from '../../shared/types';

interface AmbientStageBgProps {
  stage?: WorkshopStage;
  alertPulse?: boolean;
}

const STAGE_SCENES: Record<string, { primary: string; secondary: string; image: string }> = {
  warmup: { primary: 'rgba(37, 83, 235, 0.18)', secondary: 'rgba(13, 148, 136, 0.16)', image: '/media/hero-poster.jpg' },
  pre: { primary: 'rgba(37, 83, 235, 0.16)', secondary: 'rgba(56, 189, 248, 0.18)', image: '/media/scene-goal.jpg' },
  goal: { primary: 'rgba(37, 83, 235, 0.20)', secondary: 'rgba(245, 158, 11, 0.14)', image: '/media/scene-goal.jpg' },
  priority: { primary: 'rgba(13, 148, 136, 0.20)', secondary: 'rgba(245, 158, 11, 0.15)', image: '/media/scene-priority.jpg' },
  time: { primary: 'rgba(79, 70, 229, 0.18)', secondary: 'rgba(13, 148, 136, 0.18)', image: '/media/scene-time.jpg' },
  classroom: { primary: 'rgba(13, 148, 136, 0.20)', secondary: 'rgba(37, 83, 235, 0.16)', image: '/media/scene-classroom-calm.jpg' },
  post: { primary: 'rgba(13, 148, 136, 0.20)', secondary: 'rgba(16, 185, 129, 0.16)', image: '/media/scene-classroom-calm.jpg' },
  week_plan: { primary: 'rgba(37, 83, 235, 0.18)', secondary: 'rgba(13, 148, 136, 0.18)', image: '/media/scene-priority.jpg' },
  certificate: { primary: 'rgba(37, 83, 235, 0.18)', secondary: 'rgba(245, 158, 11, 0.18)', image: '/media/hero-poster.jpg' },
};

export const AmbientStageBg: React.FC<AmbientStageBgProps> = ({ stage = 'warmup', alertPulse = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scene = STAGE_SCENES[stage] || STAGE_SCENES.warmup;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || motionPaused()) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const particles = Array.from({ length: 38 }, (_, idx) => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1.6 + Math.random() * 3.0,
      vx: (Math.random() - 0.5) * 0.34,
      vy: -0.14 - Math.random() * 0.28,
      alpha: 0.22 + Math.random() * 0.38,
      hue: idx % 3 === 0 ? 'gold' : idx % 3 === 1 ? 'teal' : 'cobalt',
    }));

    const draw = () => {
      animId = requestAnimationFrame(draw);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -12) {
          p.y = canvas.height + 12;
          p.x = Math.random() * canvas.width;
        }
        if (p.x < -12) p.x = canvas.width + 12;
        if (p.x > canvas.width + 12) p.x = -12;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle =
          p.hue === 'gold'
            ? `rgba(217, 119, 6, ${p.alpha})`
            : p.hue === 'teal'
            ? `rgba(13, 148, 136, ${p.alpha})`
            : `rgba(37, 83, 235, ${p.alpha})`;
        ctx.fill();

        // Subtle constellation lines between nearby luminous nodes
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 135) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(37, 83, 235, ${(1 - dist / 135) * 0.08})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }
    };
    draw();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div aria-hidden="true" className="no-print pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#F3F7FF]">
      {/* Stage-Reactive Animated Photographic Scene with Slow Ken Burns Depth */}
      <img
        key={scene.image}
        src={scene.image}
        alt=""
        className="bousla-ken-burns absolute inset-0 h-full w-full object-cover opacity-[0.17] transition-opacity duration-700"
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 80% 15%, rgba(255,255,255,0.55) 0%, rgba(243,247,255,0.86) 55%, rgba(235,244,255,0.92) 100%)',
        }}
      />

      {/* Dynamic Mood Radial Orbs */}
      <div
        className="bousla-orb-float absolute -top-40 -right-32 h-[560px] w-[560px] rounded-full blur-3xl transition-colors duration-700"
        style={{ background: alertPulse ? 'rgba(245, 158, 11, 0.26)' : scene.primary }}
      />
      <div
        className="bousla-orb-float-rev absolute -bottom-44 -left-32 h-[560px] w-[560px] rounded-full blur-3xl transition-colors duration-700"
        style={{ background: scene.secondary }}
      />

      {/* Counter-Rotating Astrolabe Compass Geometry Rings */}
      <svg
        viewBox="0 0 1200 800"
        className="bousla-orbit-slow absolute inset-0 h-full w-full opacity-[0.26]"
        preserveAspectRatio="xMidYMid slice"
      >
        <circle cx="600" cy="400" r="245" fill="none" stroke="#2553EB" strokeWidth="1.2" strokeDasharray="5 12" />
        <circle cx="600" cy="400" r="385" fill="none" stroke="#D97706" strokeWidth="1" strokeDasharray="8 16" />
        <circle cx="600" cy="400" r="525" fill="none" stroke="#0D9488" strokeWidth="0.85" strokeOpacity="0.55" />
      </svg>

      {/* Living Light Constellation Particles */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
};
