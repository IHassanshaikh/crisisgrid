'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronDown, Compass, LogOut, Menu, Type, UserRound, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/format';
import { navFor, type NavDef } from '@/lib/nav';
import { useRealtime } from '@/lib/realtime';
import { Logo } from './Logo';
import { NotificationBell } from './NotificationBell';
import { Onboarding, openTour } from './Onboarding';
import { Tooltip } from './Tooltip';
import { Avatar, SimulationTag, cx } from './ui';

/** Kept for older callers; navigation now comes from the signed-in user's role. */
export interface NavItem {
  href: string;
  label: string;
}

const TEXT_SIZE_KEY = 'cg_text_size';

function useTextSize() {
  const [large, setLarge] = useState(false);
  useEffect(() => {
    try {
      const on = window.localStorage.getItem(TEXT_SIZE_KEY) === 'large';
      setLarge(on);
      document.documentElement.classList.toggle('text-large', on);
    } catch {
      /* ignore */
    }
  }, []);
  function toggle() {
    const next = !large;
    setLarge(next);
    document.documentElement.classList.toggle('text-large', next);
    try {
      window.localStorage.setItem(TEXT_SIZE_KEY, next ? 'large' : 'normal');
    } catch {
      /* ignore */
    }
  }
  return { large, toggle };
}

function isCurrent(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

function Badge({ n }: { n: number }) {
  if (!n) return null;
  return (
    <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold leading-[18px] text-white">
      {n > 99 ? '99+' : n}
      <span className="sr-only"> unread</span>
    </span>
  );
}

function NavLink({ item, pathname, count, compact }: { item: NavDef; pathname: string; count: number; compact: boolean }) {
  const active = isCurrent(pathname, item.href);
  return (
    <Tooltip content={item.tip}>
      <Link
        href={item.href}
        aria-current={active ? 'page' : undefined}
        className={cx(
          'relative inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors',
          active ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-neutral-soft hover:text-ink',
        )}
      >
        <item.icon className="h-4 w-4 shrink-0" aria-hidden />
        <span className={cx(compact && 'sr-only xl:not-sr-only')}>{item.label}</span>
        {item.badge === 'messages' && <Badge n={count} />}
      </Link>
    </Tooltip>
  );
}

function UserMenu() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const { large, toggle } = useTextSize();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  if (!user) return null;

  async function handleSignOut() {
    setOpen(false);
    await signOut();
    router.replace('/login');
  }

  const item = 'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-ink-2 hover:bg-neutral-soft hover:text-ink';
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 transition hover:bg-neutral-soft"
      >
        <Avatar name={user.display_name} id={user.id} size={32} />
        <span className="hidden text-left leading-tight md:block">
          <span className="block text-sm font-semibold text-ink">{user.display_name}</span>
          <span className="block text-xs text-ink-3">{ROLE_LABEL[user.role]}</span>
        </span>
        <ChevronDown className="h-4 w-4 text-ink-3" aria-hidden />
        <span className="sr-only">Account menu</span>
      </button>
      {open && (
        <div className="cg-pop absolute right-0 z-50 mt-2 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-xl">
          <div className="px-3 py-2 md:hidden">
            <p className="text-sm font-semibold text-ink">{user.display_name}</p>
            <p className="text-xs text-ink-3">{ROLE_LABEL[user.role]}</p>
          </div>
          <Link href="/profile" className={item} onClick={() => setOpen(false)}>
            <UserRound className="h-4 w-4" aria-hidden /> My profile
          </Link>
          <button
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              openTour();
            }}
          >
            <Compass className="h-4 w-4" aria-hidden /> Take the tour
          </button>
          <button type="button" className={item} onClick={toggle} aria-pressed={large}>
            <Type className="h-4 w-4" aria-hidden /> {large ? 'Normal text size' : 'Larger text'}
          </button>
          <div className="my-1 border-t border-line" />
          <button type="button" className={cx(item, 'text-danger hover:text-danger')} onClick={handleSignOut}>
            <LogOut className="h-4 w-4" aria-hidden /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** App header used on every signed-in page: logo, role-based navigation, notifications and the account menu. */
export function CommandHeader({ extra }: { nav?: NavItem[]; current?: string; extra?: React.ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname() ?? '/';
  const { unreadMessages } = useRealtime();
  const [mobileOpen, setMobileOpen] = useState(false);
  const items = navFor(user?.role);
  // Show icons only on mid-size screens when there are many items.
  const compact = items.length > 6;

  useEffect(() => setMobileOpen(false), [pathname]);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-4">
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-2 hover:bg-neutral-soft lg:hidden"
            onClick={() => setMobileOpen((o) => !o)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          >
            {mobileOpen ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
          </button>
          <Link href={user ? '/dashboard' : '/login'} className="shrink-0 rounded-md" aria-label="CrisisGrid home">
            <Logo size={30} />
          </Link>

          {items.length > 0 && (
            <nav aria-label="Main" className="ml-2 hidden items-center gap-0.5 lg:flex">
              {items.map((it) => (
                <NavLink key={it.href} item={it} pathname={pathname} count={unreadMessages} compact={compact} />
              ))}
            </nav>
          )}

          <div className="ml-auto flex items-center gap-1.5">
            {extra}
            <span className="hidden 2xl:inline-flex">
              <SimulationTag />
            </span>
            {user && <NotificationBell />}
            <UserMenu />
          </div>
        </div>

        {mobileOpen && items.length > 0 && (
          <nav id="mobile-nav" aria-label="Main" className="cg-pop border-t border-line bg-surface px-3 py-2 lg:hidden">
            <ul className="grid gap-1 sm:grid-cols-2">
              {items.map((it) => {
                const active = isCurrent(pathname, it.href);
                return (
                  <li key={it.href}>
                    <Link
                      href={it.href}
                      aria-current={active ? 'page' : undefined}
                      className={cx('flex items-start gap-3 rounded-lg px-3 py-2.5', active ? 'bg-accent-soft' : 'hover:bg-neutral-soft')}
                    >
                      <it.icon className={cx('mt-0.5 h-5 w-5 shrink-0', active ? 'text-accent' : 'text-ink-2')} aria-hidden />
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                          {it.label}
                          {it.badge === 'messages' && <Badge n={unreadMessages} />}
                        </span>
                        <span className="block text-xs text-ink-3">{it.tip}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="px-3 py-2">
              <SimulationTag />
            </div>
          </nav>
        )}
      </header>
      <Onboarding />
    </>
  );
}
