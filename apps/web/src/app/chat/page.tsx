'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCheck, MessagesSquare, Search, Send } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useRequireRole } from '@/lib/auth';
import { ROLE_LABEL, timeAgo } from '@/lib/format';
import { useLiveEvent, useRealtime } from '@/lib/realtime';
import type { ChatMessage, Conversation } from '@/lib/types';
import { CommandHeader } from '@/components/CommandHeader';
import { InfoTip } from '@/components/Tooltip';
import { Avatar, Button, Notice, Spinner, cx, inputClass } from '@/components/ui';

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

type Pending = ChatMessage & { pending?: boolean; failed?: boolean };

export default function ChatPage() {
  const user = useRequireRole();
  const { online, connected, setUnreadMessages } = useRealtime();
  const [convs, setConvs] = useState<Conversation[] | null>(null);
  const [convError, setConvError] = useState<string | null>(null);
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Pending[] | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [filter, setFilter] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const partnerRef = useRef<string | null>(null);
  partnerRef.current = partnerId;

  const loadConvs = useCallback(async () => {
    try {
      setConvs(await api.conversations());
      setConvError(null);
    } catch (e) {
      setConvError(e instanceof ApiError ? e.message : 'Could not load conversations.');
    }
  }, []);

  const markRead = useCallback(
    async (id: string) => {
      try {
        const r = await api.markRead(id);
        setUnreadMessages(r.unread);
        setConvs((list) => list?.map((c) => (c.id === id ? { ...c, unread: 0 } : c)) ?? null);
      } catch {
        /* next poll catches up */
      }
    },
    [setUnreadMessages],
  );

  const loadThread = useCallback(
    async (id: string) => {
      try {
        const r = await api.messagesWith(id);
        if (partnerRef.current !== id) return;
        setThreadError((e) => (e?.startsWith('Could not load') ? null : e));
        // Keep messages still sending (or failed) that the server does not have.
        setMessages((list) => [...r.messages, ...(list ?? []).filter((m) => (m.pending || m.failed) && m.recipient_id === id)]);
        if (r.messages.some((m) => m.sender_id === id && !m.read_at)) markRead(id);
      } catch (e) {
        setThreadError(e instanceof ApiError ? e.message : 'Could not load messages.');
      }
    },
    [markRead],
  );

  useEffect(() => {
    if (!user) return;
    loadConvs();
    const w = new URLSearchParams(window.location.search).get('with');
    if (w) setPartnerId(w);
  }, [user, loadConvs]);

  useEffect(() => {
    if (!partnerId) return;
    setMessages(null);
    setThreadError(null);
    loadThread(partnerId);
  }, [partnerId, loadThread]);

  // Only a new last message scrolls; a refresh must not pull someone away from older messages.
  const lastId = messages?.at(-1)?.id;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [lastId]);

  useLiveEvent(['message', 'messages_read', 'user'], (d, type) => {
    if (type === 'reconnected') {
      loadConvs();
      if (partnerRef.current) loadThread(partnerRef.current);
      return;
    }
    if (type === 'user') return loadConvs();
    if (type === 'messages_read') {
      const ev = d as { by?: string; at?: string };
      if (ev.by && ev.by === partnerRef.current) {
        setMessages((list) => list?.map((m) => (m.sender_id === user?.id && !m.read_at ? { ...m, read_at: ev.at ?? new Date().toISOString() } : m)) ?? null);
      }
      return;
    }
    const msg = (d as { message?: ChatMessage }).message;
    if (!msg) return;
    const other = msg.sender_id === user?.id ? msg.recipient_id : msg.sender_id;
    if (other === partnerRef.current) {
      setMessages((list) => {
        if (!list || list.some((m) => m.id === msg.id)) return list;
        // My own message can arrive here before the send request returns: swap it for the
        // "Sending…" copy instead of showing it twice.
        const pendingIdx = msg.sender_id === user?.id ? list.findIndex((m) => m.pending && m.body === msg.body) : -1;
        if (pendingIdx >= 0) return list.map((m, i) => (i === pendingIdx ? msg : m));
        return [...list, msg];
      });
      if (msg.sender_id !== user?.id && document.visibilityState === 'visible') markRead(other);
    }
    loadConvs();
  });

  const partner = convs?.find((c) => c.id === partnerId) ?? null;
  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (convs ?? []).filter((c) => !f || c.display_name.toLowerCase().includes(f) || (c.team ?? '').toLowerCase().includes(f));
  }, [convs, filter]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || !partnerId || !user) return;
    const temp: Pending = {
      id: `tmp-${Date.now()}`,
      sender_id: user.id,
      recipient_id: partnerId,
      body,
      created_at: new Date().toISOString(),
      read_at: null,
      pending: true,
    };
    setMessages((list) => [...(list ?? []), temp]);
    setText('');
    try {
      const saved = await api.sendMessage(partnerId, body);
      // The live event may have added it already.
      setMessages((list) => {
        const without = (list ?? []).filter((m) => m.id !== temp.id);
        return without.some((m) => m.id === saved.id) ? without : [...without, saved];
      });
      loadConvs();
    } catch (err) {
      setMessages((list) => list?.map((m) => (m.id === temp.id ? { ...m, pending: false, failed: true } : m)) ?? null);
      setThreadError(err instanceof ApiError ? err.message : 'Message not sent.');
      setText(body);
    }
  }

  if (!user) {
    return (
      <main id="main" className="p-8">
        <Spinner />
      </main>
    );
  }

  let lastDay = '';
  const lastMine = [...(messages ?? [])].reverse().find((m) => m.sender_id === user.id && !m.pending && !m.failed);

  return (
    <>
      <CommandHeader />
      <main id="main" className="mx-auto max-w-[1440px] p-4 md:p-6">
        <div className="cg-card cg-rise grid h-[calc(100vh-10rem)] min-h-[480px] overflow-hidden rounded-xl border border-line bg-surface md:grid-cols-[320px_minmax(0,1fr)]">
          {/* People */}
          <aside aria-label="Conversations" className={cx('flex min-h-0 flex-col border-line md:border-r', partnerId && 'hidden md:flex')}>
            <div className="border-b border-line p-3">
              <h1 className="flex items-center gap-1.5 text-lg font-semibold text-ink">
                <MessagesSquare className="h-5 w-5 text-accent" aria-hidden /> Chat
                <InfoTip side="right">Direct messages with anyone on the team. Green dot = online now. Messages are stored, so history stays after you sign out.</InfoTip>
                <span className={cx('ml-auto inline-flex items-center gap-1 text-xs font-medium', connected ? 'text-ok' : 'text-ink-3')}>
                  <span className={cx('h-2 w-2 rounded-full', connected ? 'bg-[#16a34a]' : 'bg-line-strong')} aria-hidden />
                  {connected ? 'Live' : 'Connecting…'}
                </span>
              </h1>
              <label className="relative mt-2 block">
                <span className="sr-only">Find a person</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
                <input className={cx(inputClass, 'pl-9')} placeholder="Find a person…" value={filter} onChange={(e) => setFilter(e.target.value)} />
              </label>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {convError && (
                <div className="p-3">
                  <Notice tone="danger" action={<Button size="sm" onClick={loadConvs}>Retry</Button>}>
                    {convError}
                  </Notice>
                </div>
              )}
              {!convs && !convError && (
                <div className="p-4">
                  <Spinner />
                </div>
              )}
              {convs?.length === 0 && <p className="p-4 text-sm text-ink-3">Nobody else has an account yet. Invite your team to sign up.</p>}
              <ul>
                {shown.map((c) => {
                  const isOnline = online.has(c.id);
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => setPartnerId(c.id)}
                        aria-current={partnerId === c.id ? 'true' : undefined}
                        className={cx(
                          'flex w-full items-center gap-3 border-b border-line px-3 py-3 text-left transition',
                          partnerId === c.id ? 'bg-accent-soft' : 'hover:bg-canvas',
                        )}
                      >
                        <Avatar name={c.display_name} id={c.id} size={40} online={isOnline} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className={cx('truncate text-sm', c.unread ? 'font-bold text-ink' : 'font-medium text-ink')}>{c.display_name}</span>
                            {c.last_at && <span className="shrink-0 text-[11px] text-ink-3">{timeAgo(c.last_at)}</span>}
                          </span>
                          <span className="flex items-center justify-between gap-2">
                            <span className={cx('truncate text-xs', c.unread ? 'font-semibold text-ink' : 'text-ink-3')}>
                              {c.last_body ? `${c.last_sender_id === user.id ? 'You: ' : ''}${c.last_body}` : ROLE_LABEL[c.role]}
                            </span>
                            {c.unread > 0 && (
                              <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold leading-5 text-white">
                                {c.unread}
                                <span className="sr-only"> unread</span>
                              </span>
                            )}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </aside>

          {/* Conversation */}
          <section aria-label="Conversation" className={cx('flex min-h-0 flex-col', !partnerId && 'hidden md:flex')}>
            {!partnerId ? (
              <div className="m-auto max-w-sm p-6 text-center">
                <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                  <MessagesSquare className="h-7 w-7" aria-hidden />
                </span>
                <p className="mt-3 font-semibold text-ink">Choose someone to message</p>
                <p className="mt-1 text-sm text-ink-2">Pick a teammate on the left. New messages appear instantly for both of you.</p>
              </div>
            ) : (
              <>
                <header className="flex items-center gap-3 border-b border-line px-4 py-3">
                  <button type="button" className="rounded p-1 text-ink-2 hover:bg-neutral-soft md:hidden" onClick={() => setPartnerId(null)} aria-label="Back to conversations">
                    <ArrowLeft className="h-5 w-5" aria-hidden />
                  </button>
                  {partner ? (
                    <>
                      <Avatar name={partner.display_name} id={partner.id} size={38} online={online.has(partner.id)} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{partner.display_name}</p>
                        <p className="truncate text-xs text-ink-3">
                          {ROLE_LABEL[partner.role]}
                          {partner.team ? ` · ${partner.team}` : ''} ·{' '}
                          {online.has(partner.id) ? <span className="font-medium text-ok">Online now</span> : partner.last_seen_at ? `Last seen ${timeAgo(partner.last_seen_at)}` : 'Offline'}
                        </p>
                      </div>
                      <Link href={`/people`} className="ml-auto hidden text-sm font-medium text-accent hover:underline sm:block">
                        View profile
                      </Link>
                    </>
                  ) : (
                    <p className="text-sm text-ink-3">{convs ? 'This person is not available.' : 'Loading…'}</p>
                  )}
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto bg-canvas px-4 py-4" aria-live="polite" aria-relevant="additions">
                  {threadError && (
                    <div className="mb-3">
                      <Notice tone="danger">{threadError}</Notice>
                    </div>
                  )}
                  {!messages && !threadError && <Spinner label="Loading messages" />}
                  {messages?.length === 0 && (
                    <p className="mx-auto mt-10 max-w-xs text-center text-sm text-ink-3">No messages yet. Say hello to {partner?.display_name.split(' ')[0] ?? 'them'}.</p>
                  )}
                  <ol className="space-y-1.5">
                    {messages?.map((m) => {
                      const mine = m.sender_id === user.id;
                      const day = dayLabel(m.created_at);
                      const sep = day !== lastDay;
                      lastDay = day;
                      return (
                        <React.Fragment key={m.id}>
                          {sep && (
                            <li className="py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-ink-3" aria-hidden>
                              {day}
                            </li>
                          )}
                          <li className={cx('flex', mine ? 'justify-end' : 'justify-start')}>
                            <div
                              className={cx(
                                'cg-rise max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm',
                                mine ? 'rounded-br-md bg-accent text-white' : 'rounded-bl-md border border-line bg-surface text-ink',
                                m.failed && 'bg-danger',
                                m.pending && 'opacity-70',
                              )}
                            >
                              <span className="sr-only">{mine ? 'You' : partner?.display_name}: </span>
                              <p className="whitespace-pre-wrap break-words">{m.body}</p>
                              <p className={cx('mt-0.5 flex items-center justify-end gap-1 text-[11px]', mine ? 'text-white/75' : 'text-ink-3')}>
                                {m.failed ? 'Not sent' : m.pending ? 'Sending…' : clock(m.created_at)}
                                {mine && m.id === lastMine?.id && m.read_at && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <CheckCheck className="h-3.5 w-3.5" aria-hidden /> Seen
                                  </span>
                                )}
                              </p>
                            </div>
                          </li>
                        </React.Fragment>
                      );
                    })}
                  </ol>
                  <div ref={endRef} />
                </div>

                <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3">
                  <label htmlFor="chat-input" className="sr-only">
                    Message
                  </label>
                  <textarea
                    id="chat-input"
                    rows={1}
                    value={text}
                    maxLength={4000}
                    disabled={!partner}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        send();
                      }
                    }}
                    placeholder={partner ? `Message ${partner.display_name.split(' ')[0]}… (Enter to send, Shift+Enter for a new line)` : ''}
                    className={cx(inputClass, 'max-h-40 min-h-[42px] resize-none')}
                  />
                  <Button type="submit" variant="primary" disabled={!text.trim() || !partner} aria-label="Send message" className="h-[42px]">
                    <Send className="h-4 w-4" aria-hidden />
                  </Button>
                </form>
              </>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
