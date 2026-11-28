'use client';

import React, { useId } from 'react';
import { HelpCircle } from 'lucide-react';
import { cx } from './ui';

/**
 * Hover/focus tooltip. The trigger keeps its own accessible name; the tip text is
 * linked with aria-describedby so screen readers announce it too.
 */
export function Tooltip({
  content,
  children,
  side = 'bottom',
  className,
  disabled = false,
}: {
  content: React.ReactNode;
  children: React.ReactElement<{ 'aria-describedby'?: string }>;
  side?: 'bottom' | 'top' | 'right' | 'bottom-end';
  className?: string;
  /** Hide the tip, e.g. while the menu it describes is open. */
  disabled?: boolean;
}) {
  const id = useId();
  if (disabled) return <span className={cx('relative inline-flex', className)}>{children}</span>;
  const pos = {
    bottom: 'left-1/2 top-full mt-2 -translate-x-1/2',
    'bottom-end': 'right-0 top-full mt-2',
    top: 'left-1/2 bottom-full mb-2 -translate-x-1/2',
    right: 'left-full top-1/2 ml-2 -translate-y-1/2',
  }[side];
  return (
    <span className={cx('group/tt relative inline-flex', className)}>
      {React.cloneElement(children, { 'aria-describedby': id })}
      <span
        role="tooltip"
        id={id}
        className={cx(
          'pointer-events-none absolute z-50 w-max max-w-[260px] rounded-md bg-[#0f1722] px-2.5 py-1.5 text-xs font-normal leading-snug text-white shadow-lg',
          'invisible opacity-0 transition duration-150 group-hover/tt:visible group-hover/tt:opacity-100 group-focus-within/tt:visible group-focus-within/tt:opacity-100',
          pos,
        )}
      >
        {content}
      </span>
    </span>
  );
}

/** Small "?" that explains a feature in one or two sentences. */
export function InfoTip({ children, label = 'What is this?', side = 'bottom' }: { children: React.ReactNode; label?: string; side?: 'bottom' | 'top' | 'right' }) {
  return (
    <Tooltip content={children} side={side}>
      <button type="button" className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-3 hover:bg-neutral-soft hover:text-accent" aria-label={label}>
        <HelpCircle className="h-4 w-4" aria-hidden />
      </button>
    </Tooltip>
  );
}
