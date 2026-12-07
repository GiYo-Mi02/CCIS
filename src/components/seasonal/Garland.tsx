import type { ReactNode } from 'react';
import type { Season } from './seasons';
import { PAROL_COLORS, ParolShape } from './art/Parol';

/**
 * A thin garland hung just under the navigation bar, repeated across the full width: parols and
 * Christmas bulbs in winter, blossoms in spring, fiesta banderitas in summer, leaves in fall.
 * Decorative only; it never takes a click, so links under it stay usable.
 */

const INK = '#123524';
const SEGMENTS = 32;

/** A point on the drooping wire of one 120-unit segment (a quadratic curve that dips to y = 16). */
const wire = (t: number) => ({ x: 120 * t, y: (1 - t) ** 2 * 6 + 2 * (1 - t) * t * 26 + t ** 2 * 6 });
const WIRE_PATH = 'M0 6Q60 26 120 6';

const BULB_COLORS = ['#C8102E', '#FFBC00', '#2E9D5B', '#2563EB'] as const;
const FLAG_COLORS = ['#C8102E', '#FFBC00', '#2563EB', '#2E9D5B', '#EC4899'] as const;
const LEAF_COLORS = ['#D9772B', '#B8462B', '#E0A526', '#8C5A2B'] as const;

function WinterSegment({ index, twinkle }: { index: number; twinkle: boolean }) {
  const top = wire(0.5);
  return (
    <>
      <path d={WIRE_PATH} stroke={INK} strokeOpacity="0.55" strokeWidth="1.2" />
      {[0.16, 0.32, 0.68, 0.84].map((t, bulb) => {
        const point = wire(t);
        return (
          <g
            key={t}
            className={twinkle ? 'animate-twinkle' : undefined}
            style={twinkle ? { animationDelay: `${((index * 4 + bulb) % 7) * 0.35}s` } : undefined}
          >
            <rect x={point.x - 1.4} y={point.y - 0.5} width="2.8" height="2.6" rx="0.6" fill={INK} />
            <ellipse cx={point.x} cy={point.y + 5.2} rx="2.6" ry="3.6" fill={BULB_COLORS[(index + bulb) % BULB_COLORS.length]} />
          </g>
        );
      })}
      <g className={twinkle ? 'animate-sway' : undefined} style={twinkle ? { animationDelay: `${(index % 5) * -0.8}s` } : undefined}>
        <path d={`M60 ${top.y}v4`} stroke={INK} strokeOpacity="0.55" strokeWidth="1" />
        <g transform={`translate(${60 - 15.6} ${top.y + 4}) scale(0.78)`}>
          {/* The bulbs carry the twinkle; the parols only sway, to keep repaints light. */}
          <ParolShape color={PAROL_COLORS[index % PAROL_COLORS.length]} />
        </g>
      </g>
    </>
  );
}

function SummerSegment({ index }: { index: number }) {
  return (
    <>
      <path d={WIRE_PATH} stroke={INK} strokeOpacity="0.5" strokeWidth="1" />
      {[0.1, 0.3, 0.5, 0.7, 0.9].map((t, flag) => {
        const point = wire(t);
        return (
          <polygon
            key={t}
            points={`${point.x - 8},${point.y} ${point.x + 8},${point.y} ${point.x},${point.y + 18}`}
            fill={FLAG_COLORS[(index * 5 + flag) % FLAG_COLORS.length]}
            stroke={INK}
            strokeOpacity="0.35"
            strokeWidth="0.6"
          />
        );
      })}
    </>
  );
}

function Blossom({ x, y }: { x: number; y: number }) {
  return (
    <g>
      {[0, 72, 144, 216, 288].map(degrees => {
        const angle = ((degrees - 90) * Math.PI) / 180;
        return <circle key={degrees} cx={x + 3.6 * Math.cos(angle)} cy={y + 3.6 * Math.sin(angle)} r="2.8" fill="#F7C4D1" stroke="#E07A98" strokeWidth="0.5" />;
      })}
      <circle cx={x} cy={y} r="1.7" fill="#FFBC00" />
    </g>
  );
}

function SpringSegment() {
  return (
    <>
      <path d={WIRE_PATH} stroke="#4F8A3C" strokeWidth="1.6" />
      {[0.12, 0.38, 0.62, 0.88].map(t => {
        const point = wire(t);
        return <ellipse key={t} cx={point.x} cy={point.y + 3} rx="2.4" ry="4.4" fill="#6FAE4F" transform={`rotate(${t < 0.5 ? 30 : -30} ${point.x} ${point.y + 3})`} />;
      })}
      {[0.25, 0.5, 0.75].map(t => {
        const point = wire(t);
        return <Blossom key={t} x={point.x} y={point.y + 2} />;
      })}
    </>
  );
}

function FallSegment({ index, sway }: { index: number; sway: boolean }) {
  return (
    <>
      <path d={WIRE_PATH} stroke="#6B4423" strokeOpacity="0.7" strokeWidth="1.2" />
      {[0.2, 0.5, 0.8].map((t, leaf) => {
        const point = wire(t);
        return (
          <g key={t} className={sway ? 'animate-sway' : undefined} style={sway ? { animationDelay: `${((index + leaf) % 4) * -0.9}s` } : undefined}>
            <path d={`M${point.x} ${point.y}v3`} stroke="#6B4423" strokeWidth="0.8" />
            <path
              d={`M${point.x} ${point.y + 3}q7 8 0 17q-7-9 0-17z`}
              fill={LEAF_COLORS[(index * 3 + leaf) % LEAF_COLORS.length]}
              stroke="#5A3418"
              strokeOpacity="0.4"
              strokeWidth="0.6"
            />
          </g>
        );
      })}
    </>
  );
}

export default function Garland({ season, animate }: { season: Season; animate: boolean }) {
  const segment = (index: number): ReactNode => {
    switch (season) {
      case 'winter': return <WinterSegment index={index} twinkle={animate} />;
      case 'summer': return <SummerSegment index={index} />;
      case 'spring': return <SpringSegment />;
      case 'fall': return <FallSegment index={index} sway={animate} />;
    }
  };

  return (
    <div
      aria-hidden="true"
      data-seasonal-garland={season}
      className="pointer-events-none absolute inset-x-0 top-full flex h-10 select-none overflow-hidden sm:h-12"
    >
      {Array.from({ length: SEGMENTS }, (_, index) => (
        <svg key={index} viewBox="0 0 120 64" fill="none" focusable="false" className="h-full w-auto shrink-0 overflow-visible">
          {segment(index)}
        </svg>
      ))}
    </div>
  );
}
