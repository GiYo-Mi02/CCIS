import React, { useState } from 'react';
import { initialsOf } from '../../lib/showcase/format';

const SIZES = {
  xs: { box: 'h-6 w-6 text-[0.625rem]', px: 24 },
  sm: { box: 'h-9 w-9 text-xs', px: 36 },
  md: { box: 'h-11 w-11 text-sm', px: 44 },
  lg: { box: 'h-20 w-20 text-2xl', px: 80 },
} as const;

/** Only Google profile photos are shown; the database already refuses any other address. */
const GOOGLE_PHOTO = /^https:\/\/lh3\.googleusercontent\.com\/[^\s"<>]+$/;

interface AuthorAvatarProps {
  name: string;
  url: string | null | undefined;
  size?: keyof typeof SIZES;
  /** "sun" for the initials disc on a dark green ground. */
  tone?: 'forest' | 'sun';
  className?: string;
}

/** The student's Google photo, or their initials when there is none or it fails to load. */
export default function AuthorAvatar({ name, url, size = 'md', tone = 'forest', className = '' }: AuthorAvatarProps) {
  const [failed, setFailed] = useState(false);
  const { box, px } = SIZES[size];
  const showPhoto = Boolean(url && GOOGLE_PHOTO.test(url) && !failed);

  if (showPhoto) {
    return (
      <img
        src={url as string}
        alt=""
        width={px}
        height={px}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${box} shrink-0 rounded-full bg-mint object-cover ring-2 ring-card ${className}`}
      />
    );
  }
  return (
    <span aria-hidden="true" className={`${box} flex shrink-0 items-center justify-center rounded-full font-display font-bold ${tone === 'sun' ? 'bg-sun text-forest-deep' : 'bg-forest text-sun'} ${className}`}>
      {size === 'xs' ? initialsOf(name).slice(0, 1) : initialsOf(name)}
    </span>
  );
}
