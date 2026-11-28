'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { CommandHeader } from './CommandHeader';
import { cx } from './ui';

/** Layout for public pages (About, Contact, Privacy, Terms): readable column, works signed in or out. */
export function InfoPage({ title, intro, updated, children, wide = false }: { title: string; intro?: React.ReactNode; updated?: string; children: React.ReactNode; wide?: boolean }) {
  const { user, ready } = useAuth();
  const signedOutLinks =
    ready && !user ? (
      <span className="flex items-center gap-2">
        <Link href="/login" className="rounded-md px-3 py-1.5 text-sm font-medium text-ink-2 hover:bg-neutral-soft hover:text-ink">
          Sign in
        </Link>
        <Link href="/signup" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
          Create account
        </Link>
      </span>
    ) : null;

  return (
    <>
      <CommandHeader extra={signedOutLinks} />
      <main id="main" className={cx('mx-auto space-y-6 px-4 py-8 md:py-12', wide ? 'max-w-5xl' : 'max-w-3xl')}>
        <header className="cg-rise">
          <h1 className="text-3xl font-semibold tracking-tight text-ink md:text-4xl">{title}</h1>
          {intro && <p className="mt-3 text-lg text-ink-2">{intro}</p>}
          {updated && <p className="mt-2 text-sm text-ink-3">Last updated {updated}</p>}
        </header>
        <div className="cg-prose cg-rise">{children}</div>
      </main>
    </>
  );
}
