'use client';

import React, { useId } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, Clock, Info, Loader2, XCircle } from 'lucide-react';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({
  variant = 'secondary',
  size = 'md',
  busy = false,
  className,
  children,
  disabled,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'md' | 'lg' | 'sm'; busy?: boolean }) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-md font-medium transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100';
  const sizes = { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4 text-sm', lg: 'h-12 px-5 text-base' };
  const variants: Record<Variant, string> = {
    primary: 'bg-accent text-white shadow-sm hover:bg-accent-hover hover:shadow',
    secondary: 'border border-line-strong bg-surface text-ink hover:bg-neutral-soft',
    danger: 'border border-danger/40 bg-surface text-danger hover:bg-danger-soft',
    ghost: 'text-ink-2 hover:bg-neutral-soft hover:text-ink',
  };
  return (
    <button
      type="button"
      className={cx(base, sizes[size], variants[variant], className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export type Tone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

const TONE_CLASS: Record<Tone, string> = {
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-accent-soft text-accent',
  neutral: 'bg-neutral-soft text-ink-2',
};

const TONE_ICON: Record<Tone, React.ComponentType<{ className?: string }>> = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  danger: XCircle,
  info: Clock,
  neutral: CircleDashed,
};

/** Status label: always text + icon, never colour alone. */
export function Status({
  tone,
  children,
  className,
  icon,
}: {
  tone: Tone;
  children: React.ReactNode;
  className?: string;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  const Icon = icon ?? TONE_ICON[tone];
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap', TONE_CLASS[tone], className)}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {children}
    </span>
  );
}

export function Card({ children, className, as: As = 'section', ...rest }: React.HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' | 'article' }) {
  return (
    <As className={cx('cg-card rounded-lg border border-line bg-surface', className)} {...rest}>
      {children}
    </As>
  );
}

export function Notice({
  tone = 'info',
  title,
  children,
  action,
  live = false,
}: {
  tone?: Tone;
  title?: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  live?: boolean;
}) {
  const Icon = tone === 'ok' ? CheckCircle2 : tone === 'info' || tone === 'neutral' ? Info : AlertTriangle;
  const border = { ok: 'border-ok/30', warn: 'border-warn/30', danger: 'border-danger/30', info: 'border-accent/25', neutral: 'border-line' }[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : live ? 'status' : undefined}
      className={cx('flex items-start gap-3 rounded-md border px-3.5 py-3 text-sm', TONE_CLASS[tone], border)}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 text-ink">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cx(title && 'mt-0.5', 'text-ink-2')}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: Tone }) {
  const color = tone === 'danger' ? 'text-danger' : tone === 'warn' ? 'text-warn' : tone === 'ok' ? 'text-ok' : 'text-ink';
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className={cx('tabular mt-0.5 text-xl font-semibold', color)}>{value}</dd>
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => React.ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">
        {label}
      </label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && !error && (
        <p id={hintId} className="mt-1 text-xs text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} className="mt-1 text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export const inputClass =
  'w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-3 aria-[invalid=true]:border-danger';

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm text-ink-3">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {label}
    </span>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-3">{children}</p>;
}

export function Details({ summary, children }: { summary: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-md border border-line">
      <summary className="cursor-pointer list-none px-3.5 py-2.5 text-sm font-medium text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="mr-1.5 inline-block transition-transform group-open:rotate-90">›</span>
        {summary}
      </summary>
      <div className="border-t border-line px-3.5 py-3">{children}</div>
    </details>
  );
}

export function SimulationTag() {
  return (
    <span
      data-testid="simulation-tag"
      className="inline-flex items-center gap-1 rounded border border-warn/40 bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn"
    >
      <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
      Drill — simulated data
    </span>
  );
}

const AVATAR_COLORS = ['#1d5bb8', '#0a6b42', '#9a4a06', '#7b2a9b', '#b42318', '#0e7490', '#4f46e5', '#a16207'];

/** Initials avatar with an optional presence dot (only where presence is useful: people and chat). */
export function Avatar({ name, id, size = 36, online }: { name: string; id: string; size?: number; online?: boolean }) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span
        aria-hidden
        className="inline-flex h-full w-full items-center justify-center rounded-full font-semibold text-white"
        style={{ background: AVATAR_COLORS[h % AVATAR_COLORS.length], fontSize: size * 0.38 }}
      >
        {initials}
      </span>
      {online !== undefined && (
        <span
          className={cx(
            'absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-surface',
            online ? 'bg-[#16a34a]' : 'bg-[#9aa4b0]',
          )}
          style={{ width: Math.max(10, size * 0.3), height: Math.max(10, size * 0.3) }}
        >
          <span className="sr-only">{online ? 'Online' : 'Offline'}</span>
        </span>
      )}
    </span>
  );
}

/** Page title row: heading, one-line description, optional help tip and actions. */
export function PageHeader({
  title,
  description,
  help,
  actions,
  icon: Icon,
}: {
  title: string;
  description?: React.ReactNode;
  help?: React.ReactNode;
  actions?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="cg-rise flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-ink">
          {Icon && (
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Icon className="h-5 w-5" aria-hidden />
            </span>
          )}
          {title}
          {help}
        </h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Accessible modal dialog using the native <dialog> element (focus trap and Esc for free). */
export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
    if (!open && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
    }
  }, [open]);
  const titleId = useId();
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={cx(
        'cg-dialog m-auto w-[calc(100%-2rem)] rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-[#0f1722]/50',
        wide ? 'max-w-3xl' : 'max-w-lg',
      )}
    >
      {open && (
        <div className="max-h-[85vh] overflow-y-auto">
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-5 py-3.5">
            <h2 id={titleId} className="text-base font-semibold">
              {title}
            </h2>
            <button type="button" onClick={onClose} className="rounded-md p-1.5 text-ink-3 hover:bg-neutral-soft hover:text-ink" aria-label="Close">
              <XCircle className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <div className="px-5 py-4">{children}</div>
        </div>
      )}
    </dialog>
  );
}

export const selectClass =
  'w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink aria-[invalid=true]:border-danger';

export { cx, AlertTriangle };
