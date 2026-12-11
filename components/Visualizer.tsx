"use client";

import { useEffect, useRef } from "react";

type Props = { active: boolean; size?: number };

/**
 * موجات هادئة حول زر التشغيل.
 * تُرسم توليديًا ولا تمر عبر Web Audio عمدًا: توجيه الصوت عبر AudioContext
 * يوقف التشغيل في الخلفية وعند قفل الشاشة على iOS، وهذا يتعارض مع MediaSession.
 */
export default function Visualizer({ active, size = 260 }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const center = size / 2;
    const baseRadius = size * 0.3;
    const rings = 3;
    const points = 120;
    let energy = 0;
    let raf = 0;

    const draw = (t: number) => {
      const target = activeRef.current ? 1 : 0.15;
      energy += (target - energy) * 0.03;
      ctx.clearRect(0, 0, size, size);

      for (let r = 0; r < rings; r++) {
        const phase = t / (1800 + r * 500) + r * 1.7;
        const amp = (reduceMotion ? 2 : 6 + r * 3) * energy;
        const radius = baseRadius + r * (size * 0.055);
        ctx.beginPath();
        for (let i = 0; i <= points; i++) {
          const a = (i / points) * Math.PI * 2;
          const wave =
            Math.sin(a * (3 + r) + phase) * amp +
            Math.sin(a * (5 + r * 2) - phase * 1.3) * amp * 0.45;
          const x = center + Math.cos(a) * (radius + wave);
          const y = center + Math.sin(a) * (radius + wave);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        const alpha = (0.55 - r * 0.15) * (0.4 + energy * 0.6);
        ctx.strokeStyle = `rgba(201, 162, 75, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.5 - r * 0.3;
        ctx.stroke();
      }
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="pointer-events-none absolute inset-0 m-auto"
    />
  );
}
