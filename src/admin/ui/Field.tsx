import { useId, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';

export const controlClass = 'min-h-11 w-full rounded-lg border border-forest/25 bg-card px-3 text-sm text-ink placeholder:text-ink-soft/80 hover:border-forest/45 focus-visible:border-forest focus-visible:outline-2 focus-visible:outline-forest disabled:bg-admin-bg disabled:opacity-60 md:min-h-10';

interface SearchFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  /** Puts the cursor here when the dialog around it opens. */
  startHere?: boolean;
}

export function SearchField({ label, value, onChange, placeholder, className = '', startHere }: SearchFieldProps) {
  const id = useId();
  return (
    <div className={`relative ${className}`}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <Search size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft" />
      <input
        id={id}
        type="search"
        data-autofocus={startHere || undefined}
        value={value}
        maxLength={100}
        onChange={event => onChange(event.target.value)}
        placeholder={placeholder}
        className={`${controlClass} pr-11 pl-9 [&::-webkit-search-cancel-button]:hidden`}
      />
      {value && (
        <button type="button" onClick={() => onChange('')} aria-label="Clear search" className="absolute top-1/2 right-0 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-forest md:size-10">
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

interface SelectFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  className?: string;
}

/** A filter: its first option names it, so the label stays for screen readers only. */
export function SelectField({ label, value, onChange, children, className = '' }: SelectFieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <select id={id} value={value} onChange={event => onChange(event.target.value)} className={`${controlClass} cursor-pointer`}>
        {children}
      </select>
    </div>
  );
}

interface FieldProps {
  label: string;
  hint?: ReactNode;
  className?: string;
  /** Receives the id that ties the control to its label. */
  children: (id: string) => ReactNode;
}

/** A labelled form control. */
export function Field({ label, hint, className = '', children }: FieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="block pb-1.5 text-sm font-semibold text-ink">{label}</label>
      {children(id)}
      {hint && <p className="pt-1.5 text-sm text-ink-soft">{hint}</p>}
    </div>
  );
}
