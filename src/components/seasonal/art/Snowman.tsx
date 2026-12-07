/**
 * A snowman in headphones and a red scarf, holding an open laptop. Flat, outlined like the
 * site's line doodles.
 */

const INK = '#123524';
const SNOW_EDGE = '#9FB8CF';

export default function Snowman({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 100 140" fill="none" className={className}>
      <ellipse cx="50" cy="134" rx="36" ry="5" fill="#D5E3F0" />

      {/* Stick arms reaching for the laptop */}
      <path d="M31 60L12 46M16 49l-6 1M16 49l-1-6" stroke="#8C5A2B" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M69 60l12 10-8 22" stroke="#8C5A2B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />

      {/* Body */}
      <circle cx="50" cy="104" r="30" fill="#FFFFFF" stroke={SNOW_EDGE} strokeWidth="1.5" />
      <circle cx="50" cy="62" r="22" fill="#FFFFFF" stroke={SNOW_EDGE} strokeWidth="1.5" />
      <circle cx="50" cy="56" r="2.2" fill={INK} />
      <circle cx="50" cy="66" r="2.2" fill={INK} />

      {/* Head, face and headphones */}
      <circle cx="50" cy="28" r="16" fill="#FFFFFF" stroke={SNOW_EDGE} strokeWidth="1.5" />
      <circle cx="44" cy="25" r="2" fill={INK} />
      <circle cx="56" cy="25" r="2" fill={INK} />
      <path d="M50 29l13 3-13 3z" fill="#F97316" stroke={INK} strokeWidth="0.6" strokeLinejoin="round" />
      <path d="M43 36c4 3 10 3 14 0" stroke={INK} strokeWidth="1.4" strokeLinecap="round" strokeDasharray="0.1 3.2" />
      <path d="M32 28a18 18 0 0 1 36 0" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <rect x="28" y="23" width="8" height="12" rx="3.5" fill="#2E9D5B" stroke={INK} strokeWidth="1" />
      <rect x="64" y="23" width="8" height="12" rx="3.5" fill="#2E9D5B" stroke={INK} strokeWidth="1" />

      {/* Scarf */}
      <path d="M33 42c11 7 23 7 34 0v6c-11 7-23 7-34 0z" fill="#C8102E" stroke={INK} strokeWidth="1" strokeLinejoin="round" />
      <path d="M58 47l5 16-7 1-3-15z" fill="#C8102E" stroke={INK} strokeWidth="1" strokeLinejoin="round" />
      <path d="M57.5 56l6-1" stroke="#FFBC00" strokeWidth="1.4" />

      {/* Laptop */}
      <rect x="32" y="82" width="36" height="22" rx="2.2" fill="#1E293B" stroke={INK} strokeWidth="1.3" />
      <text x="50" y="96.5" textAnchor="middle" fontSize="10" fontFamily="ui-monospace, monospace" fontWeight="700" fill="#34D399">
        {'</>'}
      </text>
      <path d="M27 104h46l-5 5H32z" fill="#94A3B8" stroke={INK} strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  );
}
