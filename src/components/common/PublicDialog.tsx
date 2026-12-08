import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface PublicDialogProps {
  titleId: string;
  onClose: () => void;
  className: string;
  children: ReactNode;
}

export default function PublicDialog({ titleId, onClose, className, children }: PublicDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[data-dialog-close]')?.focus();
    document.body.style.overflow = 'hidden';

    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-auto overscroll-contain rounded-blob border border-forest/25 bg-card p-0 text-ink shadow-lift backdrop:bg-forest-deep/70 backdrop:backdrop-blur-xs ${className}`}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </dialog>,
    document.body,
  );
}
