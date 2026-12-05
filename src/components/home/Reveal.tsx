import React, { useEffect, useRef, useState } from 'react';

/**
 * Slides a block in once, the first time it scrolls into view, from the left, the right or below.
 *
 * A revealed block stays revealed: scrolling back up never hides it again, and the ids are kept for
 * the whole visit, so returning to the home page from another page shows what was already seen
 * without playing it again. One IntersectionObserver serves every block on the page.
 * The motion itself is CSS (.reveal in src/index.css) and respects reduced motion.
 */

export type RevealFrom = 'left' | 'right' | 'up';

const revealedIds = new Set<string>();
const onVisible = new WeakMap<Element, () => void>();
let sharedObserver: IntersectionObserver | null = null;

function observer(): IntersectionObserver {
  if (sharedObserver) return sharedObserver;
  sharedObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        onVisible.get(entry.target)?.();
        onVisible.delete(entry.target);
        sharedObserver?.unobserve(entry.target);
      }
    },
    // Start a little before the block is fully in, so it lands as the reader arrives.
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  return sharedObserver;
}

const canObserve = () => typeof window !== 'undefined' && 'IntersectionObserver' in window;

interface RevealProps {
  /** A stable, unique name for the block: it is how a seen block is remembered. */
  id: string;
  from?: RevealFrom;
  /** Extra delay in milliseconds, to stagger blocks that enter together. */
  delay?: number;
  className?: string;
  children: React.ReactNode;
}

export default function Reveal({ id, from = 'up', delay = 0, className = '', children }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<boolean>(() => revealedIds.has(id) || !canObserve());

  useEffect(() => {
    if (shown) return undefined;
    const element = ref.current;
    if (!element) return undefined;
    const io = observer();
    onVisible.set(element, () => {
      revealedIds.add(id);
      setShown(true);
    });
    io.observe(element);
    return () => {
      io.unobserve(element);
      onVisible.delete(element);
    };
  }, [id, shown]);

  return (
    <div
      ref={ref}
      className={`reveal ${className}`}
      data-reveal={from}
      data-shown={shown ? '' : undefined}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}
