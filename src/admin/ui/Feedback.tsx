import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import Button from './Button';

/** Placeholder rows while a list loads. */
export function SkeletonRows({ rows = 5, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" className="divide-y divide-line">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex animate-pulse items-center gap-3 px-4 py-4 motion-reduce:animate-none">
          <span className="size-10 rounded-full bg-forest/10" />
          <span className="flex-1 space-y-2">
            <span className="block h-3.5 w-2/5 rounded bg-forest/10" />
            <span className="block h-3 w-3/5 rounded bg-forest/7" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** What a list says when it has nothing to show. */
export function EmptyNote({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <Icon size={28} aria-hidden="true" className="text-leaf" />
      <p className="mt-3 text-base font-bold text-ink">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm leading-relaxed text-ink-soft">{children}</div>}
    </div>
  );
}

export function LoadError({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-admin-danger/30 bg-admin-danger/6 px-4 py-3 text-sm text-ink">
      <span>{children}</span>
      <Button size="sm" onClick={onRetry}>Try again</Button>
    </div>
  );
}
