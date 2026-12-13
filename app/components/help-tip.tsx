'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * A round "?" that explains the control beside it. Opens on hover with a mouse,
 * and on tap or Enter everywhere else, since phones have no hover.
 */
export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const id = useId();
  const open = pinned || hovered;

  function close() {
    setPinned(false);
    setHovered(false);
  }

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span
      ref={root}
      className="relative flex"
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setPinned((current) => !current)}
        onBlur={close}
        className="hover:text-ink flex h-11 w-8 flex-none cursor-pointer items-center justify-center"
      >
        <span aria-hidden="true" className="border-control flex h-5 w-5 items-center justify-center rounded-full border text-xs font-bold">
          ?
        </span>
      </button>
      {open && (
        <span
          role="tooltip"
          id={id}
          className="bg-ink text-paper absolute bottom-full left-1/2 z-50 w-60 -translate-x-1/2 animate-[fade-rise_160ms_ease-out] rounded-lg px-3 py-2 text-left text-sm font-normal"
        >
          {children}
        </span>
      )}
    </span>
  );
}
