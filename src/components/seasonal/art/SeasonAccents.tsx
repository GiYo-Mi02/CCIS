/** Small still pieces for the home hero: a snow drift, a summer sun, a blossom branch, a leaf pile. */

const INK = '#123524';

/** A wavy bank of snow along the bottom edge; stretches to any width. */
export function SnowDrift({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 1200 40" preserveAspectRatio="none" fill="none" className={className}>
      <path
        d="M0 22C150 6 300 30 450 18S750 4 900 20s200 10 300-6v26H0z"
        fill="#FFFFFF"
        stroke="#D5E3F0"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const RAYS = Array.from({ length: 12 }, (_, index) => (index * 30 * Math.PI) / 180);

/** A sun in sunglasses; its rays turn slowly when motion is allowed. */
export function SummerSun({ spin = false, className = '' }: { spin?: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 100 100" fill="none" className={className}>
      <g className={spin ? 'animate-spin-slow' : undefined}>
        {RAYS.map(angle => (
          <path
            key={angle}
            d={`M${50 + 30 * Math.cos(angle)} ${50 + 30 * Math.sin(angle)}L${50 + 44 * Math.cos(angle)} ${50 + 44 * Math.sin(angle)}`}
            stroke="#FFBC00"
            strokeWidth="4"
            strokeLinecap="round"
          />
        ))}
      </g>
      <circle cx="50" cy="50" r="24" fill="#FFBC00" stroke={INK} strokeWidth="1.6" />
      <rect x="34" y="42" width="13" height="9" rx="3.5" fill={INK} />
      <rect x="53" y="42" width="13" height="9" rx="3.5" fill={INK} />
      <path d="M47 45.5h6" stroke={INK} strokeWidth="1.6" />
      <path d="M41 59c5 5 13 5 18 0" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function Blossom({ x, y, r = 5 }: { x: number; y: number; r?: number }) {
  return (
    <g>
      {[0, 72, 144, 216, 288].map(degrees => {
        const angle = ((degrees - 90) * Math.PI) / 180;
        return <circle key={degrees} cx={x + r * Math.cos(angle)} cy={y + r * Math.sin(angle)} r={r * 0.75} fill="#F7C4D1" stroke="#E07A98" strokeWidth="0.6" />;
      })}
      <circle cx={x} cy={y} r={r * 0.45} fill="#FFBC00" />
    </g>
  );
}

/** A cherry-blossom branch reaching in from the top edge. */
export function BlossomBranch({ sway = false, className = '' }: { sway?: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 160 90" fill="none" className={className}>
      <g className={sway ? 'animate-sway' : undefined}>
        <path d="M160 0c-30 10-60 22-92 26S20 40 6 56" stroke="#6B4423" strokeWidth="3" strokeLinecap="round" />
        <path d="M100 18c-6 12-4 24 2 34M60 30c4 10 2 20-4 30" stroke="#6B4423" strokeWidth="1.8" strokeLinecap="round" />
        <Blossom x={6} y={56} r={5.5} />
        <Blossom x={34} y={36} />
        <Blossom x={56} y={60} r={4.5} />
        <Blossom x={80} y={24} r={5.5} />
        <Blossom x={102} y={52} r={4.5} />
        <Blossom x={128} y={10} />
      </g>
    </svg>
  );
}

const PILE_COLORS = ['#D9772B', '#B8462B', '#E0A526', '#8C5A2B'] as const;
/** Fixed positions (not random), so the pile looks the same on every render. */
const PILE = Array.from({ length: 46 }, (_, index) => ({
  x: (index * 26.3) % 1200,
  y: 26 + ((index * 7) % 11),
  angle: (index * 47) % 180,
  color: PILE_COLORS[index % PILE_COLORS.length],
}));

/** Fallen leaves along the bottom edge. */
export function LeafPile({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 1200 40" preserveAspectRatio="xMidYMax slice" fill="none" className={className}>
      {PILE.map(leaf => (
        <path
          key={`${leaf.x}-${leaf.y}`}
          d="M0 -7Q6 0 0 7Q-6 0 0 -7z"
          fill={leaf.color}
          transform={`translate(${leaf.x.toFixed(1)} ${leaf.y}) rotate(${leaf.angle})`}
        />
      ))}
    </svg>
  );
}
