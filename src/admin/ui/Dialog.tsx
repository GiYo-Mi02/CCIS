import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import Button from './Button';

const SHAPES = {
  center: 'm-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] rounded-2xl starting:translate-y-2 starting:opacity-0',
  right: 'my-0 mr-0 ml-auto h-dvh max-h-dvh w-full max-w-lg starting:translate-x-8 starting:opacity-0',
  left: 'my-0 mr-auto ml-0 h-dvh max-h-dvh w-72 max-w-[85vw] starting:-translate-x-8 starting:opacity-0',
} as const;

interface ModalShellProps {
  onClose: () => void;
  label?: string;
  labelledBy?: string;
  side?: keyof typeof SHAPES;
  className?: string;
  children: ReactNode;
}

/** A real modal: the browser keeps focus inside, Escape closes it, and focus returns where it was. */
export function ModalShell({ onClose, label, labelledBy, side = 'center', className = '', children }: ModalShellProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      aria-labelledby={labelledBy}
      className={`overflow-hidden border border-forest/20 bg-card p-0 text-ink shadow-lift transition-[opacity,translate] duration-200 backdrop:bg-forest-deep/50 motion-reduce:transition-none ${SHAPES[side]} ${className}`}
      onCancel={event => {
        // A file picker inside the dialog also fires "cancel" when it is dismissed.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      {children}
    </dialog>
  );
}

interface DialogProps {
  title: string;
  onClose: () => void;
  /** Buttons along the bottom. */
  footer?: ReactNode;
  side?: 'center' | 'right';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: ReactNode;
}

const SIZES = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-6xl' } as const;

export default function Dialog({ title, onClose, footer, side = 'center', size = 'md', children }: DialogProps) {
  const titleId = useId();
  return (
    <ModalShell onClose={onClose} labelledBy={titleId} side={side} className={side === 'center' ? SIZES[size] : ''}>
      <div className={`flex flex-col ${side === 'center' ? 'max-h-[calc(100dvh-2rem)]' : 'h-full'}`}>
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-line py-2 pr-2 pl-5">
          <h2 id={titleId} className="text-base font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-lg text-ink-soft hover:bg-forest/8 hover:text-ink focus-visible:outline-2 focus-visible:outline-forest">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </ModalShell>
  );
}

interface ConfirmDialogProps {
  title: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
  children: ReactNode;
}

export function ConfirmDialog({ title, confirmLabel, onConfirm, onClose, danger, busy, disabled, children }: ConfirmDialogProps) {
  return (
    <Dialog
      title={title}
      size="sm"
      onClose={busy ? () => {} : onClose}
      footer={<>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={busy} disabled={disabled}>{confirmLabel}</Button>
      </>}
    >
      <div className="text-sm leading-relaxed text-ink">{children}</div>
    </Dialog>
  );
}
