import { useEffect, useRef } from 'react';
import { StructureFlowCollection } from '@designcodeio/threeui';

export function BackgroundStage() {
  const starCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = starCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const paintStars = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Deterministic PRNG so starfield stays crisp and static across renders
      let seed = 42019;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      const count = Math.min(220, Math.floor((w * h) / 7200));
      for (let i = 0; i < count; i++) {
        const x = rand() * w;
        const y = rand() * (h * 0.72);
        const r = rand() < 0.16 ? 1.35 : 0.85;
        const alpha = 0.18 + rand() * 0.55;
        ctx.fillStyle = rand() < 0.18 ? `rgba(192, 132, 252, ${alpha})` : `rgba(247, 247, 248, ${alpha})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    paintStars();
    window.addEventListener('resize', paintStars);
    return () => window.removeEventListener('resize', paintStars);
  }, []);

  return (
    <>
      {/* Static procedural starfield */}
      <canvas
        ref={starCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
      />

      {/* Royal Violet planetary rim glow arching across the top */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[520px] overflow-hidden">
        <div className="violet-rim-arc absolute inset-0" />
        <svg
          viewBox="0 0 1600 320"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-0 h-[280px] w-full opacity-90"
        >
          <defs>
            <linearGradient id="violet-arc-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(147,18,255,0)" />
              <stop offset="22%" stopColor="rgba(147,18,255,0.45)" />
              <stop offset="50%" stopColor="rgba(216,180,254,0.95)" />
              <stop offset="78%" stopColor="rgba(147,18,255,0.45)" />
              <stop offset="100%" stopColor="rgba(147,18,255,0)" />
            </linearGradient>
            <radialGradient id="violet-planet-fill" cx="50%" cy="0%" r="70%">
              <stop offset="0%" stopColor="rgba(160,32,255,0.22)" />
              <stop offset="60%" stopColor="rgba(122,28,248,0.06)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0)" />
            </radialGradient>
          </defs>
          <path
            d="M -80,235 Q 800,-120 1680,235 L 1680,0 L -80,0 Z"
            fill="url(#violet-planet-fill)"
          />
          <path
            d="M -80,235 Q 800,-120 1680,235"
            fill="none"
            stroke="url(#violet-arc-stroke)"
            strokeWidth="2.2"
          />
        </svg>
      </div>

      {/* ThreeUI StructureFlowCollection particle dome background */}
      <div className="shader-frame" aria-hidden="true">
        <StructureFlowCollection
          variant="structure-flow"
          speed={1.0}
          pointSize={0.08}
          opacity={0.4}
          maskStart={0.2}
          maskSolid={0.5}
        />
      </div>
    </>
  );
}
