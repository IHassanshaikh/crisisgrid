'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, RefreshCw, TrendingDown, TrendingUp, Wind } from 'lucide-react';
import { AQI_BANDS, AQI_META, type AqiCity, ageLabel, isHarmful, pm25Trend, shortLabel, useCityAqi } from '@/lib/aqi';
import { Notice, cx } from './ui';

type Filter = 'IN' | 'PK' | 'all';
const FILTERS: Array<[Filter, string]> = [
  ['IN', 'India'],
  ['PK', 'Pakistan'],
  ['all', 'Both'],
];
const COLLAPSE_KEY = 'cg_aqi_collapsed';

export function AqiChip({ aqi, category, size = 'md' }: { aqi: number | null; category: AqiCity['reading']['category']; size?: 'md' | 'lg' }) {
  const m = AQI_META[category];
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-md font-bold tabular',
        size === 'lg' ? 'h-16 min-w-16 px-2 text-3xl' : 'h-9 min-w-11 px-1.5 text-base',
      )}
      style={{ background: m.color, color: m.fg }}
    >
      {aqi ?? '–'}
    </span>
  );
}

function Trend({ city }: { city: AqiCity }) {
  const t = pm25Trend(city.reading);
  if (!t || t === 'same') return null;
  const Icon = t === 'worse' ? TrendingUp : TrendingDown;
  return (
    <span className={cx('inline-flex items-center gap-1', t === 'worse' ? 'text-danger' : 'text-ok')}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {t === 'worse' ? 'Worse tomorrow' : 'Better tomorrow'}
    </span>
  );
}

export function AqiHighlight() {
  const { data, error, loading, reload } = useCityAqi();
  const [filter, setFilter] = useState<Filter>('IN');
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === '1');
    } catch {
      /* ignore */
    }
  }, []);

  function toggle() {
    setCollapsed((c) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !c;
    });
  }

  const cities = useMemo(
    () =>
      (data?.cities ?? [])
        .filter((c) => filter === 'all' || c.country_code === filter)
        .sort((a, b) => (b.reading.aqi ?? -1) - (a.reading.aqi ?? -1)),
    [data, filter],
  );
  const withReading = cities.filter((c) => c.reading.aqi !== null);
  // "Worst now" must be a current reading; an old one is used (and labelled) only if nothing is current.
  const worst = withReading.find((c) => !c.reading.stale) ?? withReading[0];
  const harmful = withReading.filter((c) => isHarmful(c.reading.category));
  const place = filter === 'IN' ? 'Indian' : filter === 'PK' ? 'Pakistani' : '';

  return (
    <section aria-labelledby="aqi-now" className="overflow-hidden rounded-lg border border-line bg-surface">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2.5">
        <h2 id="aqi-now" className="flex items-center gap-2 text-base font-semibold text-ink">
          <Wind className="h-4 w-4 text-accent" aria-hidden />
          Air quality now
        </h2>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">
          <span className="h-1.5 w-1.5 rounded-full bg-danger" aria-hidden />
          Live
        </span>
        {collapsed && worst && (
          <span className="text-sm text-ink-2">
            Worst: <strong className="text-ink">{worst.name}</strong> {worst.reading.aqi} · {AQI_META[worst.reading.category].label}
            {worst.reading.stale && ` · Old reading (${ageLabel(worst.reading.observed_at)})`}
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          {!collapsed && (
            <div role="radiogroup" aria-label="Country" className="flex rounded-md border border-line p-0.5">
              {FILTERS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={filter === id}
                  onClick={() => setFilter(id)}
                  className={cx(
                    'rounded px-2.5 py-1 text-xs font-medium',
                    filter === id ? 'bg-accent text-white' : 'text-ink-2 hover:bg-neutral-soft hover:text-ink',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={reload}
            className="rounded p-1.5 text-ink-3 hover:bg-neutral-soft hover:text-ink"
            aria-label="Refresh air quality"
          >
            <RefreshCw className={cx('h-4 w-4', loading && 'animate-spin')} aria-hidden />
          </button>
          <button
            type="button"
            onClick={toggle}
            className="rounded p-1.5 text-ink-3 hover:bg-neutral-soft hover:text-ink"
            aria-expanded={!collapsed}
            aria-controls="aqi-body"
            aria-label={collapsed ? 'Show air quality' : 'Hide air quality'}
          >
            {collapsed ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronUp className="h-4 w-4" aria-hidden />}
          </button>
        </div>
      </header>

      {!collapsed && (
        <div id="aqi-body">
          {error && !data && (
            <div className="p-4">
              <Notice tone="warn">Cannot load air quality right now. {error}</Notice>
            </div>
          )}
          {data && !data.configured && (
            <div className="p-4">
              <Notice tone="info">Live air quality is off. Add a free aqicn.org token as AQI_TOKEN in .env and restart the API.</Notice>
            </div>
          )}
          {!data && !error && <p className="px-4 py-6 text-sm text-ink-3">Loading live readings…</p>}

          {data?.configured && (
            <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
              {worst ? (
                <div className="rounded-lg p-4" style={{ background: AQI_META[worst.reading.category].soft }}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-2">Worst {place} city now</p>
                  <div className="mt-2 flex items-center gap-3">
                    <AqiChip aqi={worst.reading.aqi} category={worst.reading.category} size="lg" />
                    <div className="min-w-0">
                      <p className="text-lg font-semibold leading-tight text-ink">{worst.name}</p>
                      <p className="text-sm font-medium text-ink">{AQI_META[worst.reading.category].label}</p>
                    </div>
                  </div>
                  {worst.reading.stale && (
                    <p className="mt-2 text-xs font-semibold text-ink">Old reading ({ageLabel(worst.reading.observed_at)})</p>
                  )}
                  <p className="mt-3 text-sm text-ink">{AQI_META[worst.reading.category].advice}</p>
                  <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
                    {worst.reading.pm25 !== null && <span>PM2.5 index {worst.reading.pm25}</span>}
                    <Trend city={worst} />
                  </p>
                  {harmful.length > 0 && (
                    <p className="mt-3 border-t border-black/10 pt-2 text-sm font-medium text-ink">
                      {harmful.length} of {withReading.length} {place} cities are unhealthy or worse.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-ink-3">No station is reporting right now.</p>
              )}

              <ol className="grid content-start gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-label={`${place || 'All'} cities, worst first`}>
                {cities.map((c) => {
                  const r = c.reading;
                  const far = r.station_distance_km !== null && r.station_distance_km > 25;
                  return (
                    <li key={c.id} className="flex items-center gap-3 rounded-md border border-line px-2.5 py-2">
                      <AqiChip aqi={r.aqi} category={r.category} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">
                          {c.name}
                          {filter === 'all' && <span className="ml-1 text-xs font-normal text-ink-3">{c.country_code}</span>}
                        </p>
                        <p className="truncate text-xs text-ink-2" title={AQI_META[r.category].label}>{shortLabel(r.category)}</p>
                        {(r.stale || far) && (
                          <p className="truncate text-xs text-warn">
                            {[r.stale && `Old reading (${ageLabel(r.observed_at)})`, far && `Station ${Math.round(r.station_distance_km!)} km away`]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {data?.configured && (
            <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-4 py-2 text-xs text-ink-3">
              <div className="flex items-center gap-1" aria-label="AQI scale">
                {AQI_BANDS.map((b) => (
                  <span key={b} className="inline-flex items-center gap-1 pr-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: AQI_META[b].color }} aria-hidden />
                    {shortLabel(b)}
                  </span>
                ))}
              </div>
              <span className="ml-auto">
                {data.source.scale} ·{' '}
                <a href={data.source.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-ink">
                  {data.source.name}
                </a>{' '}
                · checked {ageLabel(data.fetched_at)}
              </span>
            </footer>
          )}
        </div>
      )}
    </section>
  );
}
