import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

/** Something to know before pressing the button below it. */
export default function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg bg-sun-soft px-3 py-2.5 text-sm leading-relaxed text-ink">
      <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
