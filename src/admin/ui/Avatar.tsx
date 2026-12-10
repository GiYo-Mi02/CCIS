import { useState } from 'react';

interface AvatarProps { name: string | null | undefined; url?: string | null; size?: 'sm' | 'md' }

export default function Avatar({ name, url, size = 'md' }: AvatarProps) {
  const [broken, setBroken] = useState<string | null>(null);
  const initials = (name ?? '').trim().split(/\s+/).map(word => word[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-mint font-bold text-forest ${size === 'sm' ? 'size-8 text-xs' : 'size-10 text-sm'}`}>
      {url && broken !== url
        ? <img src={url} alt="" width={40} height={40} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(url)} className="size-full object-cover" />
        : initials || '?'}
    </span>
  );
}
