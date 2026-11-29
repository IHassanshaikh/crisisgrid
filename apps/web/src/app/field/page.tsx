'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CloudOff, LocateFixed, Wifi } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useRequireRole } from '@/lib/auth';
import { MISSION_STATUS_LABEL, dueIn, plural } from '@/lib/format';
import { applyQueue, loadQueue, saveQueue, syncAndStore, type QueuedAction } from '@/lib/offlineQueue';
import type { Mission, MissionStatus } from '@/lib/types';
import { CommandHeader } from '@/components/CommandHeader';
import { MISSION_TONE } from '@/components/FieldWorkPanel';
import { Button, Empty, Field, Notice, Spinner, Status, cx, inputClass } from '@/components/ui';

const CACHE_KEY = 'cg_field_missions_v2';
const MIN_NOTES = 15;

const NEXT: Partial<Record<MissionStatus, { status: 'accepted' | 'en_route' | 'arrived'; label: string }>> = {
  pending: { status: 'accepted', label: 'Accept mission' },
  accepted: { status: 'en_route', label: "I'm on my way" },
  en_route: { status: 'arrived', label: "I've arrived" },
};

const PROGRESS: Array<{ key: MissionStatus; label: string }> = [
  { key: 'accepted', label: 'Accepted' },
  { key: 'en_route', label: 'On the way' },
  { key: 'arrived', label: 'On site' },
  { key: 'completed', label: 'Checked in' },
];
const ORDER: MissionStatus[] = ['pending', 'accepted', 'en_route', 'arrived', 'completed'];

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

type Gps = { lat: number; lon: number; accuracy: number | null; source: 'device' | 'manual' };

function useOnline(forceOffline: boolean) {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online && !forceOffline;
}

function CheckInForm({ mission, online, onDone }: { mission: Mission; online: boolean; onDone: (msg: { tone: 'ok' | 'warn'; text: string }) => void; }) {
  const [code, setCode] = useState('');
  const [notes, setNotes] = useState('');
  const [gps, setGps] = useState<Gps | null>(null);
  const [manual, setManual] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLon, setManualLon] = useState('');
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function locate() {
    if (!('geolocation' in navigator)) {
      setGpsError('This device cannot share its location. Enter it by hand.');
      setManual(true);
      return;
    }
    setLocating(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy), source: 'device' });
        setManual(false);
        setLocating(false);
      },
      (err) => {
        setGpsError(err.code === err.PERMISSION_DENIED ? 'Location permission was refused.' : 'Could not get a location fix.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  }

  const location: Gps | null = manual
    ? manualLat && manualLon && !Number.isNaN(Number(manualLat)) && !Number.isNaN(Number(manualLon))
      ? { lat: Number(manualLat), lon: Number(manualLon), accuracy: null, source: 'manual' }
      : null
    : gps;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (location && (Math.abs(location.lat) > 90 || Math.abs(location.lon) > 180)) {
      setError('Check the location: latitude is -90 to 90 and longitude -180 to 180.');
      return;
    }
    const payload = {
      check_in_code: code.trim(),
      gps_lat: location?.lat ?? null,
      gps_lon: location?.lon ?? null,
      gps_source: location?.source ?? 'manual',
      gps_accuracy_m: location?.accuracy ?? null,
      notes: notes.trim(),
    };
    if (!online) {
      const q = loadQueue();
      q.push({ id: uid(), kind: 'evidence', missionId: mission.id, missionTitle: mission.title, payload, queuedAt: new Date().toISOString() });
      saveQueue(q);
      onDone({ tone: 'warn', text: 'Saved on this phone. It will be sent when you are back online.' });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.submitEvidence(mission.id, payload);
      if (res.verification.next_status === 'completed') onDone({ tone: 'ok', text: 'Checked in. Mission complete.' });
      else onDone({ tone: 'warn', text: `Sent for coordinator review: ${res.verification.flag_labels.join(', ')}.` });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the check-in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-line bg-surface p-4" aria-labelledby="checkin-heading" noValidate>
      <h2 id="checkin-heading" className="text-base font-semibold text-ink">Check in at the site</h2>
      {error && <Notice tone="danger">{error}</Notice>}

      <Field label="Check-in code" hint="Shown on the site sign, or ask the coordinator. Looks like CG-ABC234.">
        {(p) => (
          <input
            {...p}
            className={cx(inputClass, 'h-12 font-mono text-base uppercase')}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
        )}
      </Field>

      <div>
        <p className="mb-1 text-sm font-medium text-ink">Your location</p>
        {!manual && (
          <>
            <Button size="lg" className="w-full" onClick={locate} busy={locating}>
              <LocateFixed className="h-5 w-5" aria-hidden />
              {gps ? 'Update my location' : 'Use my location'}
            </Button>
            <p className="mt-1 text-sm text-ink-2" aria-live="polite">
              {gps ? `Location found (accurate to about ${gps.accuracy ?? '?'} m).` : gpsError ?? 'Uses your phone’s GPS.'}
            </p>
            <button type="button" className="mt-1 text-sm text-accent underline" onClick={() => setManual(true)}>
              Enter location by hand instead
            </button>
          </>
        )}
        {manual && (
          <div className="space-y-2">
            <Notice tone="warn">Typed-in locations are always sent for coordinator review.</Notice>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Latitude">
                {(p) => <input {...p} className={cx(inputClass, 'h-12')} inputMode="decimal" value={manualLat} onChange={(e) => setManualLat(e.target.value)} />}
              </Field>
              <Field label="Longitude">
                {(p) => <input {...p} className={cx(inputClass, 'h-12')} inputMode="decimal" value={manualLon} onChange={(e) => setManualLon(e.target.value)} />}
              </Field>
            </div>
            <button type="button" className="text-sm text-accent underline" onClick={() => setManual(false)}>
              Use GPS instead
            </button>
          </div>
        )}
      </div>

      <Field label="What did you find?" hint={`At least ${MIN_NOTES} characters. ${notes.trim().length}/${MIN_NOTES}`}>
        {(p) => (
          <textarea
            {...p}
            rows={3}
            className={cx(inputClass, 'text-base')}
            placeholder="e.g. Centre open, power on, 40 people inside, water available"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        )}
      </Field>

      <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy}>
        {online ? 'Send check-in' : 'Save check-in (offline)'}
      </Button>
    </form>
  );
}

export default function FieldPage() {
  const user = useRequireRole(['field_responder']);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [practiceOffline, setPracticeOffline] = useState(false);
  const online = useOnline(practiceOffline);
  const [queue, setQueue] = useState<QueuedAction[]>([]);
  const [message, setMessage] = useState<{ tone: 'ok' | 'warn' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [fromCache, setFromCache] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.missions();
      setMissions(data);
      setFromCache(false);
      try {
        window.localStorage.setItem(CACHE_KEY, JSON.stringify(data));
      } catch {
        /* ignore */
      }
    } catch {
      try {
        const cached = window.localStorage.getItem(CACHE_KEY);
        if (cached) {
          setMissions(JSON.parse(cached));
          setFromCache(true);
        }
      } catch {
        /* ignore */
      }
    } finally {
      setLoaded(true);
    }
  }, []);

  const syncing = useRef(false);

  const sync = useCallback(async () => {
    // One send at a time: a second run would post the same updates again.
    if (syncing.current) return;
    if (!loadQueue().length) return;
    syncing.current = true;
    const { result, remaining } = await syncAndStore().finally(() => {
      syncing.current = false;
    });
    setQueue(remaining);
    if (result.stoppedOffline) setMessage({ tone: 'warn', text: `Sent ${result.sent}. Still offline — the rest will be sent later.` });
    else if (result.failed.length) setMessage({ tone: 'danger', text: `Sent ${result.sent}. ${plural(result.failed.length, 'item')} could not be sent — see below.` });
    else setMessage({ tone: 'ok', text: `All ${plural(result.sent, 'saved update')} sent.` });
    await load();
  }, [load]);

  useEffect(() => {
    if (!user) return;
    setQueue(loadQueue());
    load();
  }, [user, load]);

  useEffect(() => {
    if (user && online && loadQueue().some((q) => !q.error)) sync();
  }, [online, user, sync]);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, []);

  const shown = applyQueue(missions, queue);
  const mission = shown.find((m) => m.id === selectedId) ?? null;
  const checkInWaiting = queue.some((q) => q.missionId === selectedId && q.kind === 'evidence' && !q.error);

  async function advance(m: Mission) {
    const next = NEXT[m.status];
    if (!next) return;
    if (!online) {
      const q = loadQueue();
      q.push({ id: uid(), kind: 'status', missionId: m.id, missionTitle: m.title, payload: { status: next.status }, queuedAt: new Date().toISOString() });
      saveQueue(q);
      setQueue(q);
      setMessage({ tone: 'warn', text: 'Saved on this phone. It will be sent when you are back online.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await api.missionStatus(m.id, next.status);
      await load();
    } catch (err) {
      setMessage({ tone: 'danger', text: err instanceof ApiError ? err.message : 'Could not update.' });
    } finally {
      setBusy(false);
    }
  }

  function discard(id: string) {
    const q = loadQueue().filter((x) => x.id !== id);
    saveQueue(q);
    setQueue(q);
  }

  if (!user) {
    return (
      <main id="main" className="p-8">
        <Spinner />
      </main>
    );
  }

  const connection = (
    <span className={cx('inline-flex items-center gap-1 text-xs font-semibold', online ? 'text-ok' : 'text-warn')}>
      {online ? <Wifi className="h-4 w-4" aria-hidden /> : <CloudOff className="h-4 w-4" aria-hidden />}
      {online ? 'Online' : 'Offline'}
    </span>
  );

  const pendingQueue = queue.filter((q) => !q.error);
  const failedQueue = queue.filter((q) => q.error);
  const active = shown.filter((m) => m.status !== 'completed');
  const done = shown.filter((m) => m.status === 'completed');

  return (
    <>
      <CommandHeader extra={connection} />
      <main id="main" className="mx-auto max-w-xl space-y-4 p-4">
        <div role="status" aria-live="polite">
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
        </div>

        {!online && (
          <Notice tone="warn" title="You are offline">
            You can keep working. Updates are saved on this phone and sent automatically when the connection returns.
          </Notice>
        )}
        {fromCache && online && <Notice tone="info">Showing the last saved list. Tap Refresh when the connection is better.</Notice>}

        {pendingQueue.length > 0 && (
          <Notice
            tone="info"
            title={`${plural(pendingQueue.length, 'update')} waiting to send`}
            action={online ? <Button size="sm" onClick={sync}>Send now</Button> : undefined}
          >
            {pendingQueue.map((q) => q.missionTitle).join('; ')}
          </Notice>
        )}
        {failedQueue.map((q) => (
          <Notice key={q.id} tone="danger" title={`Not sent: ${q.missionTitle}`} action={<Button size="sm" onClick={() => discard(q.id)}>Dismiss</Button>}>
            {q.error}
          </Notice>
        ))}

        {mission ? (
          <section aria-labelledby="mission-heading" className="space-y-4">
            <Button variant="ghost" onClick={() => setSelectedId(null)}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> All missions
            </Button>
            <div className="rounded-lg border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <h1 id="mission-heading" className="text-lg font-semibold text-ink">{mission.title}</h1>
                <Status tone={MISSION_TONE[mission.status]}>{MISSION_STATUS_LABEL[mission.status]}</Status>
              </div>
              <p className="mt-1 text-sm text-ink-2">
                {mission.incident_title} · {mission.assigned_team}
              </p>
              {mission.status !== 'completed' && (
                <p className={cx('mt-1 text-sm font-medium', dueIn(mission.deadline).overdue ? 'text-danger' : 'text-ink')}>{dueIn(mission.deadline).text}</p>
              )}
              {mission.target_lat != null && (
                <a
                  className="mt-2 inline-block text-sm text-accent underline"
                  href={`https://www.openstreetmap.org/?mlat=${mission.target_lat}&mlon=${mission.target_lon}#map=15/${mission.target_lat}/${mission.target_lon}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open site location in a map
                </a>
              )}

              <ol className="mt-4 grid grid-cols-4 gap-1" aria-label="Progress">
                {PROGRESS.map((p) => {
                  const reached = ORDER.indexOf(mission.status) >= ORDER.indexOf(p.key) && mission.status !== 'flagged';
                  return (
                    <li key={p.key} className="text-center">
                      <span
                        aria-hidden
                        className={cx('mx-auto flex h-7 w-7 items-center justify-center rounded-full text-xs', reached ? 'bg-ok text-white' : 'bg-neutral-soft text-ink-3')}
                      >
                        {reached ? <Check className="h-4 w-4" /> : ''}
                      </span>
                      <span className={cx('mt-1 block text-xs', reached ? 'text-ink' : 'text-ink-3')}>
                        {p.label}
                        <span className="sr-only">{reached ? ' — done' : ' — not yet'}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>

            {NEXT[mission.status] && (
              <Button variant="primary" size="lg" className="h-14 w-full text-lg" busy={busy} onClick={() => advance(mission)}>
                {NEXT[mission.status]!.label}
              </Button>
            )}
            {mission.status === 'arrived' && checkInWaiting && (
              <Notice tone="info" title="Check-in saved">It will be sent when you are back online.</Notice>
            )}
            {mission.status === 'arrived' && !checkInWaiting && (
              <CheckInForm
                mission={mission}
                online={online}
                onDone={async (msg) => {
                  setMessage(msg);
                  setQueue(loadQueue());
                  await load();
                }}
              />
            )}
            {mission.status === 'flagged' && (
              <Notice tone="warn" title="Waiting for the coordinator">
                Your check-in had problems: {mission.last_issues.join(', ')}. The coordinator will accept it or ask you to check in again.
              </Notice>
            )}
            {mission.status === 'completed' && <Notice tone="ok" title="Mission complete">Thank you. Nothing more to do here.</Notice>}
          </section>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h1 className="text-lg font-semibold text-ink">My missions</h1>
              <Button size="sm" variant="ghost" onClick={load}>Refresh</Button>
            </div>
            {!loaded ? (
              <Spinner />
            ) : active.length === 0 ? (
              <Empty>No missions yet. They appear here after a coordinator approves a plan.</Empty>
            ) : (
              <ul className="space-y-2">
                {active.map((m) => {
                  const due = dueIn(m.deadline);
                  return (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(m.id)}
                        className="w-full rounded-lg border border-line bg-surface p-4 text-left hover:border-accent"
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="font-medium text-ink">{m.title}</span>
                          <Status tone={MISSION_TONE[m.status]}>{MISSION_STATUS_LABEL[m.status]}</Status>
                        </span>
                        <span className={cx('mt-1 block text-sm', due.overdue ? 'font-semibold text-danger' : 'text-ink-2')}>
                          {due.text} · {m.incident_title}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {done.length > 0 && (
              <p className="text-sm text-ink-3">{plural(done.length, 'mission')} completed.</p>
            )}
          </>
        )}

        <label className="flex items-center gap-2 border-t border-line pt-4 text-sm text-ink-2">
          <input type="checkbox" className="h-4 w-4" checked={practiceOffline} onChange={(e) => setPracticeOffline(e.target.checked)} />
          Practise offline mode (for demos)
        </label>
      </main>
    </>
  );
}
