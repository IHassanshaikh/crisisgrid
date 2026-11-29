'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { useLiveEvent, useRealtime } from '@/lib/realtime';
import type { AppNotification } from '@/lib/types';
import { Tooltip } from './Tooltip';
import { Spinner, cx } from './ui';

export function NotificationBell() {
  const router = useRouter();
  const { unreadNotifications, setUnreadNotifications } = useRealtime();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.notifications();
      setItems(r.items);
      setUnreadNotifications(r.unread);
      setError(null);
    } catch {
      setError('Could not load notifications.');
    }
  }, [setUnreadNotifications]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  useLiveEvent(['notification'], (d, type) => {
    if (!open) return;
    if (type === 'reconnected') return void load();
    const n = d as AppNotification;
    setItems((prev) => (prev?.some((x) => x.id === n.id) ? prev : [n, ...(prev ?? [])]));
  });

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

  async function openItem(n: AppNotification) {
    if (!n.read_at) {
      setItems((prev) => prev?.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)) ?? null);
      api.readNotification(n.id).then((r) => setUnreadNotifications(r.unread)).catch(() => undefined);
    }
    setOpen(false);
    if (n.link) router.push(n.link);
  }

  async function readAll() {
    try {
      await api.readAllNotifications();
    } catch {
      setError('Could not mark them as read. Try again.');
      return;
    }
    setError(null);
    setUnreadNotifications(0);
    setItems((prev) => prev?.map((x) => ({ ...x, read_at: x.read_at ?? new Date().toISOString() })) ?? null);
  }

  return (
    <div ref={box} className="relative">
      <Tooltip content="Notifications: task assignments, progress updates and account changes." side="bottom-end" disabled={open}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="true"
          aria-label={`Notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ''}`}
          className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-2 transition hover:bg-neutral-soft hover:text-ink"
        >
          <Bell className="h-5 w-5" aria-hidden />
          {unreadNotifications > 0 && (
            <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold leading-[18px] text-white">
              {unreadNotifications > 99 ? '99+' : unreadNotifications}
            </span>
          )}
        </button>
      </Tooltip>
      {open && (
        <div className="cg-pop absolute right-0 z-50 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <p className="text-sm font-semibold text-ink">Notifications</p>
            <button
              type="button"
              onClick={readAll}
              disabled={!unreadNotifications}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-accent hover:bg-accent-soft disabled:opacity-40"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden /> Mark all read
            </button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {error && <p className="px-4 py-6 text-sm text-danger">{error}</p>}
            {!items && !error && (
              <div className="px-4 py-6">
                <Spinner />
              </div>
            )}
            {items?.length === 0 && <p className="px-4 py-8 text-center text-sm text-ink-3">You are all caught up.</p>}
            <ul>
              {items?.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openItem(n)}
                    className={cx('flex w-full gap-3 border-b border-line px-4 py-3 text-left transition hover:bg-canvas', !n.read_at && 'bg-accent-soft/60')}
                  >
                    <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : 'bg-accent')} aria-hidden />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-ink">{n.title}</span>
                      {n.body && <span className="mt-0.5 block text-xs text-ink-2">{n.body}</span>}
                      <span className="mt-1 block text-[11px] text-ink-3">
                        {timeAgo(n.created_at)}
                        {!n.read_at && <span className="sr-only"> · unread</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
