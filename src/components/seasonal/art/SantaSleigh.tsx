/**
 * Santa on his sleigh, coding on a laptop, pulled by a robot reindeer with antenna antlers and an
 * LED nose. Flat, outlined in the site's ink green like the rest of the line doodles.
 */

const INK = '#123524';
const STEEL = '#CBD5E1';
const SCREEN = '#1E293B';

export default function SantaSleigh({ twinkle = false, className = '' }: { twinkle?: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 240 90" fill="none" className={className}>
      {/* Reins */}
      <path d="M104 40c18 8 34 8 50 2" stroke={INK} strokeWidth="1" strokeLinecap="round" />

      {/* Gift sack */}
      <path d="M16 46c-7-18 6-26 12-26s19 8 10 26z" fill="#2E9D5B" stroke={INK} strokeWidth="1.4" />
      <path d="M22 24c4 2 8 2 12 0" stroke="#FFBC00" strokeWidth="2" strokeLinecap="round" />

      {/* Santa */}
      <circle cx="48" cy="38" r="14" fill="#C8102E" stroke={INK} strokeWidth="1.4" />
      <circle cx="51" cy="19" r="8" fill="#F6C9A8" stroke={INK} strokeWidth="1.2" />
      <path d="M43 19c1 9 4 13 8 13s7-4 8-13c-2 3-5 4-8 4s-6-1-8-4z" fill="#FFFFFF" stroke={INK} strokeWidth="0.9" />
      <circle cx="48.5" cy="17.5" r="1" fill={INK} />
      <circle cx="54" cy="17.5" r="1" fill={INK} />
      <path d="M42 13c3-9 13-12 19-5l6 3-5 3z" fill="#C8102E" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
      <rect x="41" y="11.5" width="21" height="4.5" rx="2.2" fill="#FFFFFF" stroke={INK} strokeWidth="0.9" />
      <circle cx="67" cy="11" r="3" fill="#FFFFFF" stroke={INK} strokeWidth="0.9" />

      {/* Laptop on the sleigh's front, and the arm typing on it */}
      <path d="M56 34c6 2 10 4 15 6" stroke="#C8102E" strokeWidth="6" strokeLinecap="round" />
      <circle cx="72" cy="40" r="3" fill="#2E9D5B" stroke={INK} strokeWidth="0.9" />
      <rect x="74" y="24" width="20" height="15" rx="1.8" fill={SCREEN} stroke={INK} strokeWidth="1.2" />
      <text x="84" y="34.5" textAnchor="middle" fontSize="7" fontFamily="ui-monospace, monospace" fontWeight="700" fill="#34D399">
        {'</>'}
      </text>
      <path d="M70 41h28" stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" />

      {/* Sleigh body and runner */}
      <path d="M12 44h84c8 0 8-8 8-8h4c0 22-10 34-28 34H24c-8 0-12-6-12-14z" fill="#C8102E" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M18 60h70" stroke="#FFBC00" strokeWidth="2" strokeLinecap="round" />
      <path d="M30 70v8M80 70v8" stroke="#D9A400" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M6 78h96c8 0 12-4 13-10" stroke="#D9A400" strokeWidth="3" strokeLinecap="round" />

      {/* Robot reindeer */}
      <path d="M150 44l-7-5" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      <path d="M156 60l-9 12M166 60l-6 14M186 60l9 12M194 59l12 10" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <rect x="150" y="38" width="48" height="22" rx="8" fill={STEEL} stroke={INK} strokeWidth="1.5" />
      <rect x="159" y="44" width="15" height="9" rx="2" fill={SCREEN} />
      <circle cx="163" cy="48.5" r="1.6" fill="#34D399" />
      <circle cx="169" cy="48.5" r="1.6" fill="#FFBC00" />
      <path d="M188 44l12-14 9 4-11 14z" fill={STEEL} stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
      <rect x="198" y="16" width="26" height="17" rx="5" fill={STEEL} stroke={INK} strokeWidth="1.5" />
      {/* Antenna antlers: circuit traces with node tips */}
      <path d="M205 16l-4-9h-6M202 10l-6 1" stroke={INK} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M216 16l4-9h6M219 10l6 1" stroke={INK} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="195" cy="7" r="1.7" fill="#FFBC00" stroke={INK} strokeWidth="0.7" />
      <circle cx="196" cy="11" r="1.4" fill="#34D399" stroke={INK} strokeWidth="0.7" />
      <circle cx="226" cy="7" r="1.7" fill="#FFBC00" stroke={INK} strokeWidth="0.7" />
      <circle cx="225" cy="11" r="1.4" fill="#34D399" stroke={INK} strokeWidth="0.7" />
      <circle cx="210" cy="23" r="2.4" fill="#22D3EE" stroke={INK} strokeWidth="0.7" />
      <g className={twinkle ? 'animate-twinkle' : undefined}>
        <circle cx="226" cy="27" r="6" fill="#EF4444" opacity="0.25" />
        <circle cx="226" cy="27" r="3.6" fill="#EF4444" stroke={INK} strokeWidth="0.8" />
      </g>
    </svg>
  );
}
