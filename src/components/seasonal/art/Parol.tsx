/**
 * A parol, the Filipino Christmas star lantern: a five-point star in a ring with two tails, drawn
 * here with LED tips and two small circuit traces for the college's tech side.
 *
 * <ParolShape> is an SVG group laid out in a 40 x 54 box, so it can hang inside a larger drawing.
 */

export const PAROL_COLORS = ['#C8102E', '#FFBC00', '#2E9D5B', '#2563EB'] as const;

const INK = '#123524';

export function starPoints(cx: number, cy: number, outer: number, inner: number): string {
  return Array.from({ length: 10 }, (_, index) => {
    const angle = ((-90 + index * 36) * Math.PI) / 180;
    const radius = index % 2 === 0 ? outer : inner;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
}

const OUTER_STAR = starPoints(20, 20, 15.5, 6.6);
const INNER_STAR = starPoints(20, 20, 6, 2.6);
const TIPS = Array.from({ length: 5 }, (_, index) => {
  const angle = ((-90 + index * 72) * Math.PI) / 180;
  return { x: 20 + 15.5 * Math.cos(angle), y: 20 + 15.5 * Math.sin(angle) };
});

interface ParolShapeProps {
  color: string;
  /** Twinkle the LED tips (only when motion is allowed). */
  twinkle?: boolean;
  /** Stagger for the twinkle, in seconds. */
  delay?: number;
}

export function ParolShape({ color, twinkle = false, delay = 0 }: ParolShapeProps) {
  return (
    <g>
      {/* The two tails (buntot) */}
      <path d="M14 34c-3 5 2 8-1 12s1 6 0 7" stroke={color} strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M26 34c3 5-2 8 1 12s-1 6 0 7" stroke={color} strokeWidth="2" strokeLinecap="round" fill="none" />
      <circle cx="13" cy="53" r="1.4" fill="#FFBC00" />
      <circle cx="27" cy="53" r="1.4" fill="#FFBC00" />
      {/* Ring with two circuit traces */}
      <circle cx="20" cy="20" r="18" fill="none" stroke={color} strokeWidth="2.2" />
      <path d="M2 20h4l2-2" stroke={INK} strokeWidth="0.9" fill="none" strokeLinecap="round" />
      <path d="M38 20h-4l-2 2" stroke={INK} strokeWidth="0.9" fill="none" strokeLinecap="round" />
      <circle cx="8.4" cy="17.6" r="0.9" fill={INK} />
      <circle cx="31.6" cy="22.4" r="0.9" fill={INK} />
      {/* Star with a lit core */}
      <polygon points={OUTER_STAR} fill={color} stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
      <polygon points={INNER_STAR} fill="#FFF6D6" />
      <g className={twinkle ? 'animate-twinkle' : undefined} style={twinkle ? { animationDelay: `${delay}s` } : undefined}>
        {TIPS.map(tip => (
          <circle key={`${tip.x}-${tip.y}`} cx={tip.x} cy={tip.y} r="1.6" fill="#FFFDF2" stroke={INK} strokeWidth="0.5" />
        ))}
      </g>
    </g>
  );
}

/** A single parol hanging from a string, for the hero corner. */
export function HangingParol({ color, twinkle, className = '' }: { color: string; twinkle: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 40 96" fill="none" className={className}>
      <path d="M20 0v31" stroke={INK} strokeOpacity="0.5" strokeWidth="1" />
      <g className={twinkle ? 'animate-sway' : undefined}>
        <path d="M20 30v12" stroke={INK} strokeOpacity="0.5" strokeWidth="1" />
        <g transform="translate(0 40)">
          <ParolShape color={color} twinkle={twinkle} />
        </g>
      </g>
    </svg>
  );
}
