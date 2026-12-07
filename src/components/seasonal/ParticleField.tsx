import { useEffect, useRef } from 'react';
import type { Season } from './seasons';

/**
 * One fixed full-screen canvas of falling (or, in summer, rising) particles for the season:
 * snowflakes with a few code glyphs in winter, petals in spring, sun glints in summer, leaves in
 * fall. It sits above the page but never takes a click, and it is decorative only.
 *
 * Costs are kept small for phones: the particle count follows the screen area within a cap, the
 * pixel ratio is capped at 2, and the loop stops whenever the tab is hidden.
 */

type Shape = 'flake' | 'glyph' | 'petal' | 'mote' | 'leaf';

interface Particle {
  x: number;
  y: number;
  size: number;
  vx: number;
  vy: number;
  sway: number;
  swaySpeed: number;
  phase: number;
  rotation: number;
  spin: number;
  alpha: number;
  color: string;
  shape: Shape;
  glyph: string;
}

interface SeasonField {
  /** Screen area (px²) per particle, and the bounds on the count. */
  areaPerParticle: number;
  min: number;
  max: number;
  rising?: boolean;
  make: (particle: Particle) => void;
}

const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];
const between = (low: number, high: number) => low + Math.random() * (high - low);

const SNOW = ['#A7C7E7', '#C4DAF0', '#FFFFFF', '#B9D3EC'] as const;
const GLYPH_COLORS = ['#2E9D5B', '#D9A400', '#C8102E'] as const;
const GLYPHS = ['0', '1', '{ }', '</>', '0', '1', ';'] as const;
const PETALS = ['#F4A7B9', '#F7C4D1', '#EE8FA8', '#FBDDE5'] as const;
const GLINTS = ['#FFBC00', '#FFD45C', '#FFE59E'] as const;
const LEAVES = ['#D9772B', '#B8462B', '#E0A526', '#8C5A2B'] as const;

const FIELDS: Record<Season, SeasonField> = {
  winter: {
    areaPerParticle: 20000,
    min: 36,
    max: 90,
    make: p => {
      const isGlyph = Math.random() < 0.12;
      p.shape = isGlyph ? 'glyph' : 'flake';
      p.size = isGlyph ? between(10, 13) : between(1.4, 4.2);
      p.vy = between(22, 58);
      p.vx = between(-6, 6);
      p.sway = between(6, 18);
      p.swaySpeed = between(0.4, 1.1);
      p.alpha = isGlyph ? between(0.45, 0.7) : between(0.6, 0.95);
      p.color = isGlyph ? pick(GLYPH_COLORS) : pick(SNOW);
      p.glyph = pick(GLYPHS);
      p.spin = 0;
    },
  },
  spring: {
    areaPerParticle: 50000,
    min: 14,
    max: 40,
    make: p => {
      p.shape = 'petal';
      p.size = between(4, 7);
      p.vy = between(24, 52);
      p.vx = between(4, 16);
      p.sway = between(14, 30);
      p.swaySpeed = between(0.5, 1.2);
      p.alpha = between(0.65, 0.9);
      p.color = pick(PETALS);
      p.spin = between(-1.6, 1.6);
    },
  },
  summer: {
    areaPerParticle: 40000,
    min: 18,
    max: 48,
    rising: true,
    make: p => {
      p.shape = 'mote';
      p.size = between(1.4, 3.4);
      p.vy = -between(10, 26);
      p.vx = between(-4, 4);
      p.sway = between(4, 12);
      p.swaySpeed = between(0.3, 0.8);
      p.alpha = between(0.45, 0.85);
      p.color = pick(GLINTS);
      p.spin = 0;
    },
  },
  fall: {
    areaPerParticle: 55000,
    min: 12,
    max: 36,
    make: p => {
      p.shape = 'leaf';
      p.size = between(6, 10);
      p.vy = between(30, 66);
      p.vx = between(-8, 12);
      p.sway = between(18, 36);
      p.swaySpeed = between(0.5, 1.1);
      p.alpha = between(0.7, 0.95);
      p.color = pick(LEAVES);
      p.spin = between(-2.4, 2.4);
    },
  },
};

const countFor = (field: SeasonField, width: number, height: number) =>
  Math.round(Math.min(field.max, Math.max(field.min, (width * height) / field.areaPerParticle)));

function spawn(field: SeasonField, width: number, height: number, anywhere: boolean): Particle {
  const particle: Particle = {
    x: Math.random() * width,
    y: 0,
    size: 2,
    vx: 0,
    vy: 30,
    sway: 0,
    swaySpeed: 1,
    phase: Math.random() * Math.PI * 2,
    rotation: Math.random() * Math.PI * 2,
    spin: 0,
    alpha: 1,
    color: '#FFFFFF',
    shape: 'flake',
    glyph: '0',
  };
  field.make(particle);
  if (anywhere) particle.y = Math.random() * height;
  else particle.y = field.rising ? height + 16 : -16;
  return particle;
}

function draw(ctx: CanvasRenderingContext2D, p: Particle, seconds: number) {
  ctx.globalAlpha = p.alpha;
  switch (p.shape) {
    case 'flake': {
      ctx.fillStyle = p.color;
      if (p.size < 3) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      // A six-armed crystal for the larger flakes.
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.2;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation + seconds * 0.3);
      ctx.beginPath();
      for (let arm = 0; arm < 3; arm += 1) {
        ctx.moveTo(-p.size * 1.6, 0);
        ctx.lineTo(p.size * 1.6, 0);
        ctx.rotate(Math.PI / 3);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }
    case 'glyph':
      ctx.fillStyle = p.color;
      ctx.fillText(p.glyph, p.x, p.y);
      return;
    case 'petal':
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    case 'mote': {
      ctx.globalAlpha = p.alpha * (0.55 + 0.45 * Math.sin(seconds * 2 + p.phase));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case 'leaf':
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      // Tumbling: squash the leaf along one axis as it turns over.
      ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.sin(seconds * 1.4 + p.phase)));
      ctx.beginPath();
      ctx.moveTo(0, -p.size);
      ctx.quadraticCurveTo(p.size * 0.85, 0, 0, p.size);
      ctx.quadraticCurveTo(-p.size * 0.85, 0, 0, -p.size);
      ctx.fill();
      ctx.strokeStyle = 'rgba(60, 30, 10, 0.3)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, -p.size * 0.8);
      ctx.lineTo(0, p.size * 1.15);
      ctx.stroke();
      ctx.restore();
      return;
  }
}

export default function ParticleField({ season }: { season: Season }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const field = FIELDS[season];
    let width = 0;
    let height = 0;
    let particles: Particle[] = [];
    let frameId = 0;
    let last = 0;
    let running = false;
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const target = countFor(field, width, height);
      if (particles.length > target) particles = particles.slice(0, target);
      while (particles.length < target) particles.push(spawn(field, width, height, true));
    };

    const frame = (time: number) => {
      const dt = Math.min((time - last) / 1000, 0.05);
      last = time;
      const seconds = time / 1000;
      ctx.clearRect(0, 0, width, height);
      for (let index = 0; index < particles.length; index += 1) {
        const p = particles[index];
        p.y += p.vy * dt;
        p.x += (p.vx + Math.sin(seconds * p.swaySpeed + p.phase) * p.sway) * dt;
        p.rotation += p.spin * dt;
        const gone = field.rising ? p.y < -20 : p.y > height + 20;
        if (gone) {
          particles[index] = spawn(field, width, height, false);
          continue;
        }
        if (p.x < -20) p.x = width + 20;
        else if (p.x > width + 20) p.x = -20;
        draw(ctx, p, seconds);
      }
      ctx.globalAlpha = 1;
      frameId = window.requestAnimationFrame(frame);
    };

    const start = () => {
      if (running) return;
      running = true;
      last = performance.now();
      frameId = window.requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      window.cancelAnimationFrame(frameId);
    };
    const onVisibilityChange = () => (document.hidden ? stop() : start());
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 150);
    };

    resize();
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('resize', onResize);

    return () => {
      stop();
      clearTimeout(resizeTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
    };
  }, [season]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="seasonal-canvas pointer-events-none fixed inset-0 z-40 h-full w-full"
    />
  );
}
