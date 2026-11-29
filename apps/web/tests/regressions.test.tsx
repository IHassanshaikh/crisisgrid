import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider } from '@/lib/auth';
import ProfilePage from '@/app/profile/page';
import ChatPage from '@/app/chat/page';
import { ApprovalGatePanel } from '@/components/ApprovalGatePanel';
import { NotificationBell } from '@/components/NotificationBell';
import { loadQueue, saveQueue, syncAndStore, type QueuedAction } from '@/lib/offlineQueue';
import type { User } from '@/lib/types';
import { plan } from './fixtures';

const listeners: Array<(data: unknown, type: string) => void> = [];

vi.mock('@/lib/realtime', async (orig) => {
  const actual = await orig<typeof import('@/lib/realtime')>();
  return {
    ...actual,
    useLiveEvent: (_types: string[], fn: (data: unknown, type: string) => void) => {
      listeners.push(fn);
    },
  };
});
vi.mock('@/lib/api', async (orig) => {
  const actual = await orig<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      notifications: vi.fn(), me: vi.fn(), updateProfile: vi.fn(), missionStatus: vi.fn(),
      conversations: vi.fn(), messagesWith: vi.fn(), sendMessage: vi.fn(), markRead: vi.fn(),
    },
  };
});
vi.mock('@/components/CommandHeader', () => ({ CommandHeader: () => null }));
import { api } from '@/lib/api';

describe('approval gate', () => {
  it('keeps the coordinator’s ticks when the screen refreshes the same plan', () => {
    const view = render(<ApprovalGatePanel plan={plan()} runs={[]} canAct onDecide={vi.fn()} />);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    // A background refresh delivers an equal plan as new objects.
    view.rerender(<ApprovalGatePanel plan={plan()} runs={[]} canAct onDecide={vi.fn()} />);
    expect(screen.getAllByRole('checkbox')[0]).not.toBeChecked();
    expect(screen.getByRole('button', { name: /Approve 1 action/ })).toBeInTheDocument();
  });
});

describe('notification list', () => {
  it('reloads on reconnect instead of adding an empty entry', async () => {
    listeners.length = 0;
    vi.mocked(api.notifications).mockResolvedValue({ items: [], unread: 0 });
    render(<NotificationBell />);
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    await screen.findByText('You are all caught up.');
    await act(async () => listeners.at(-1)!({}, 'reconnected'));
    expect(screen.getByText('You are all caught up.')).toBeInTheDocument();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});

describe('profile', () => {
  it('does not claim success when the email was cleared but cannot be removed', async () => {
    const user: User = { id: 'u-n', username: 'nadia', display_name: 'Nadia Shah', role: 'member', team: null };
    window.localStorage.setItem('cg_session_v2', JSON.stringify({ token: 't'.repeat(24), expires_at: new Date(Date.now() + 3600_000).toISOString(), user }));
    vi.mocked(api.me).mockResolvedValue({
      user,
      can_manage_tasks: false,
      profile: { ...user, email: 'nadia@example.com', bio: null, is_active: true, online: false, last_seen_at: null, created_at: '2026-11-01T00:00:00Z' },
    });
    render(
      <AuthProvider>
        <ProfilePage />
      </AuthProvider>,
    );
    const email = await screen.findByLabelText('Email');
    fireEvent.change(email, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(api.updateProfile).not.toHaveBeenCalled();
  });
});

describe('chat', () => {
  it('keeps an unsent message on screen when the conversation refreshes', async () => {
    const user: User = { id: 'u-n', username: 'nadia', display_name: 'Nadia Shah', role: 'member', team: null };
    window.localStorage.setItem('cg_session_v2', JSON.stringify({ token: 't'.repeat(24), expires_at: new Date(Date.now() + 3600_000).toISOString(), user }));
    window.history.replaceState(null, '', '/chat?with=u-b');
    Element.prototype.scrollIntoView = vi.fn();
    vi.mocked(api.conversations).mockResolvedValue([
      { id: 'u-b', username: 'bilal', display_name: 'Bilal Ahmed', role: 'member', team: null, last_seen_at: null, last_body: null, last_sender_id: null, last_at: null, unread: 0, online: false },
    ]);
    vi.mocked(api.messagesWith).mockResolvedValue({ messages: [], has_more: false });
    vi.mocked(api.sendMessage).mockRejectedValue(new Error('offline'));
    listeners.length = 0;
    render(
      <AuthProvider>
        <ChatPage />
      </AuthProvider>,
    );
    await screen.findByText(/No messages yet/);
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'Are you on site?' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await screen.findByText('Not sent');
    await act(async () => listeners.at(-1)!({}, 'reconnected'));
    expect(screen.getByText('Not sent')).toBeInTheDocument();
    expect(screen.getByText('Message not sent.')).toBeInTheDocument();
    expect(api.markRead).not.toHaveBeenCalled();
    window.history.replaceState(null, '', '/');
  });
});

describe('offline queue', () => {
  const item = (id: string): QueuedAction => ({ id, kind: 'status', missionId: id, missionTitle: id, payload: { status: 'accepted' }, queuedAt: '' });

  it('keeps an update that was saved while older ones were being sent', async () => {
    saveQueue([item('a')]);
    vi.mocked(api.missionStatus).mockImplementation(async () => {
      saveQueue([...loadQueue(), item('b')]);
      return {} as never;
    });
    const { remaining } = await syncAndStore();
    await waitFor(() => expect(remaining.map((r) => r.id)).toEqual(['b']));
    expect(loadQueue().map((r) => r.id)).toEqual(['b']);
  });
});
