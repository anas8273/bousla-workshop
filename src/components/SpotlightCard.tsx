import React, { useRef, useState } from 'react';

interface SpotlightCardProps {
  children: React.ReactNode;
  className?: string;
  accent?: 'cyan' | 'gold' | 'cobalt';
  enableTilt?: boolean;
  surface?: 'light' | 'custom';
}

export const SpotlightCard: React.FC<SpotlightCardProps> = ({
  children,
  className = '',
  accent = 'cyan',
  enableTilt = true,
  surface = 'light',
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ x: 50, y: 50, active: false });
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const glowColor =
    accent === 'gold'
      ? 'rgba(245, 158, 11, 0.20)'
      : accent === 'cobalt'
      ? 'rgba(59, 130, 246, 0.22)'
      : 'rgba(45, 212, 191, 0.20)';

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el || e.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setPos({ x, y, active: true });
    if (enableTilt) {
      const rx = ((y - 50) / 50) * -6;
      const ry = ((x - 50) / 50) * 6;
      setTilt({ rx, ry });
    }
  };

  const handleLeave = () => {
    setPos((p) => ({ ...p, active: false }));
    setTilt({ rx: 0, ry: 0 });
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={{
        transform: enableTilt && pos.active
          ? `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`
          : undefined,
        transition: pos.active ? 'transform 100ms ease-out' : 'transform 400ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className={`${surface === 'light' ? 'studio-card' : ''} relative overflow-hidden ${className}`}
    >
      {/* Pointer-Tracked Radial Spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: pos.active ? 1 : 0,
          background: `radial-gradient(420px circle at ${pos.x}% ${pos.y}%, ${glowColor}, transparent 65%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
};
