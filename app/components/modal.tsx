'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

export function Modal({ open, onClose, title, children, size = 'md' }: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: 'md' | 'lg';
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`border-hair bg-panel text-ink m-auto max-h-[92dvh] overflow-y-auto rounded-lg border p-0 shadow-float backdrop:bg-black/45 ${size === 'lg' ? 'w-[min(94vw,760px)]' : 'w-[min(92vw,560px)]'}`}
    >
      <div className="flex flex-col gap-3 p-6">
        <h2 id={titleId} className="font-display text-3xl leading-none">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
