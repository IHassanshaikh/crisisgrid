import { api, ApiError } from './api';

/** Actions taken while offline, kept in this browser and sent in order when back online. */
export interface QueuedAction {
  id: string;
  kind: 'status' | 'evidence';
  missionId: string;
  missionTitle: string;
  payload: Record<string, unknown>;
  queuedAt: string;
  error?: string;
}

const KEY = 'cg_field_queue_v2';

export function loadQueue(): QueuedAction[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as QueuedAction[]) : [];
  } catch {
    return [];
  }
}

export function saveQueue(items: QueuedAction[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* storage full or blocked */
  }
}

/**
 * Show each mission as it will be once the waiting updates are sent. Without this,
 * reloading the list from the server undoes the on-screen progress and the same
 * step gets queued twice.
 */
export function applyQueue<T extends { id: string; status: string }>(missions: T[], queue: QueuedAction[]): T[] {
  return missions.map((m) =>
    queue
      .filter((q) => q.missionId === m.id && q.kind === 'status' && !q.error)
      .reduce((acc, q) => ({ ...acc, status: q.payload.status as string }), m),
  );
}

export interface SyncResult {
  sent: number;
  failed: QueuedAction[];
  stoppedOffline: boolean;
}

/** Send the saved queue and store what is left, including anything saved while sending. */
export async function syncAndStore(): Promise<{ result: SyncResult; remaining: QueuedAction[] }> {
  const items = loadQueue();
  const { result, remaining } = await syncQueue(items);
  const handled = new Set(items.map((i) => i.id));
  const left = [...remaining, ...loadQueue().filter((i) => !handled.has(i.id))];
  saveQueue(left);
  return { result, remaining: left };
}

/**
 * Send queued actions in order. Network errors stop the sync and keep everything
 * not yet sent. Items the server rejects are kept with the reason, so the
 * responder can see what happened instead of a false "synced" message.
 */
export async function syncQueue(items: QueuedAction[]): Promise<{ result: SyncResult; remaining: QueuedAction[] }> {
  const remaining: QueuedAction[] = [];
  let sent = 0;
  let stoppedOffline = false;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (stoppedOffline || item.error) {
      remaining.push(item);
      continue;
    }
    try {
      if (item.kind === 'status') {
        await api.missionStatus(item.missionId, item.payload.status as 'accepted' | 'en_route' | 'arrived');
      } else {
        await api.submitEvidence(item.missionId, item.payload as Parameters<typeof api.submitEvidence>[1]);
      }
      sent++;
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        stoppedOffline = true;
        remaining.push(item);
      } else {
        remaining.push({ ...item, error: err instanceof Error ? err.message : 'Rejected by server' });
      }
    }
  }
  return { result: { sent, failed: remaining.filter((r) => r.error), stoppedOffline }, remaining };
}
