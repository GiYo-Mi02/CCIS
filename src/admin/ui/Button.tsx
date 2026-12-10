import type { ButtonHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-forest text-white hover:bg-forest-raised',
  secondary: 'border border-forest/25 bg-card text-ink hover:border-forest/50 hover:bg-admin-bg',
  ghost: 'text-ink-soft hover:bg-forest/8 hover:text-ink',
  danger: 'bg-admin-danger text-white hover:brightness-90',
  dangerQuiet: 'border border-admin-danger/35 bg-card text-admin-danger hover:bg-admin-danger/8',
} as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
  size?: 'md' | 'sm';
  loading?: boolean;
}

export default function Button({ variant = 'secondary', size = 'md', loading, disabled, className = '', children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold whitespace-nowrap transition-colors active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0 ${size === 'sm' ? 'md:min-h-9 md:px-3' : 'md:min-h-10'} ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
