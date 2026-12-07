import React, { useEffect, useId, useRef, useState } from 'react';
import { Facebook, Instagram, Link2, Linkedin, MoreHorizontal, Share2 } from 'lucide-react';
import { shareLinks, showcasePostUrl } from '../../lib/showcase/share';

interface ShareMenuProps {
  postId: string;
  title: string;
  /** "light" on cards and in the pop-up; "admin" for the plainer account page. */
  tone?: 'light' | 'admin';
}

/** The X mark (lucide has none): one path, drawn in currentColor. */
function XMark({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or no clipboard permission: a hidden field and the copy command.
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    return copied;
  }
}

function canShareNatively(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

function isTouchScreen(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
}

/**
 * Share one approved post. On phones the button opens the phone's own share menu (Instagram,
 * Messenger, Viber and the rest appear there when installed). Elsewhere it opens a small menu of
 * plain share links: no Facebook, LinkedIn or X script is loaded, so nothing tracks visitors.
 */
export default function ShareMenu({ postId, title, tone = 'light' }: ShareMenuProps) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const url = typeof window === 'undefined' ? '' : showcasePostUrl(window.location.origin, postId);
  const links = shareLinks(url, title);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    // Capture, so Escape closes the menu before it reaches the pop-up's own Escape handler.
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const nativeShare = async () => {
    try {
      await navigator.share({ title, text: `${title} | Students Showcase, CCIS UMak`, url });
    } catch (error) {
      if ((error as DOMException)?.name !== 'AbortError') setNotice('Sharing did not work. Try Copy link.');
    }
  };

  const onTrigger = () => {
    if (canShareNatively() && isTouchScreen()) {
      void nativeShare();
      return;
    }
    setOpen(value => !value);
  };

  const openWindow = (href: string) => {
    window.open(href, '_blank', 'noopener,noreferrer,width=600,height=650');
    setOpen(false);
  };

  const copy = async (message: string) => {
    setOpen(false);
    setNotice((await copyText(url)) ? message : 'The link could not be copied.');
  };

  const onMenuKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  const item = 'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-ink transition-colors hover:bg-mint focus-visible:bg-mint';
  const trigger = tone === 'admin'
    ? 'inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#1A3C2E]/25 px-3.5 text-xs font-bold text-[#1A3C2E] hover:bg-zinc-50'
    : 'inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-bold text-ink-soft transition-colors hover:bg-mint hover:text-forest active:scale-[0.97] motion-reduce:active:scale-100';

  return (
    // Clicks inside never reach the card underneath (which would open the pop-up).
    <div ref={rootRef} className="relative" onClick={event => event.stopPropagation()}>
      <button
        ref={triggerRef}
        type="button"
        onClick={onTrigger}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className={trigger}
      >
        <Share2 size={tone === 'admin' ? 13 : 17} aria-hidden="true" /> Share
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={`Share ${title}`}
          onKeyDown={onMenuKey}
          className="absolute bottom-full left-0 z-30 mb-2 w-64 rounded-2xl bg-card p-1.5 shadow-lift ring-1 ring-line animate-modal-zoom motion-reduce:animate-none"
        >
          <button type="button" role="menuitem" className={item} onClick={() => openWindow(links.facebook)}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1877F2] text-white"><Facebook size={16} aria-hidden="true" /></span>
            Facebook
          </button>
          <button type="button" role="menuitem" className={item} onClick={() => openWindow(links.linkedin)}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A66C2] text-white"><Linkedin size={16} aria-hidden="true" /></span>
            LinkedIn
          </button>
          <button type="button" role="menuitem" className={item} onClick={() => openWindow(links.x)}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black text-white"><XMark size={14} /></span>
            X
          </button>
          <button type="button" role="menuitem" className={item} onClick={() => void copy('Link copied. Paste it in your Instagram story, bio or message.')}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white"><Instagram size={16} aria-hidden="true" /></span>
            <span>Instagram <span className="block text-xs font-normal text-ink-soft">Copies the link to paste</span></span>
          </button>
          <button type="button" role="menuitem" className={item} onClick={() => void copy('Link copied.')}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper text-forest ring-1 ring-line"><Link2 size={16} aria-hidden="true" /></span>
            Copy link
          </button>
          {canShareNatively() && (
            <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); void nativeShare(); }}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper text-forest ring-1 ring-line"><MoreHorizontal size={16} aria-hidden="true" /></span>
              More options
            </button>
          )}
        </div>
      )}

      <span role="status" aria-live="polite" className={notice ? 'absolute bottom-full left-0 z-30 mb-2 w-max max-w-64 rounded-xl bg-forest px-3 py-2 text-xs font-semibold text-paper shadow-lift' : 'sr-only'}>
        {notice ?? ''}
      </span>
    </div>
  );
}
