'use client';

import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { CATEGORY_LABEL, RESOURCE_STATUS_LABEL, num } from '@/lib/format';
import type { CrisisMapProps } from './CrisisMap';
import { AQI_META, ageLabel } from '@/lib/aqi';

const COLORS = {
  gap: '#b42318',
  covered: '#0a6b42',
  incident: '#9a4a06',
  resource: '#1d5bb8',
  stale: '#5f6b78',
};

/** Build popup content with text nodes only, so names from the database can never inject HTML. */
export function popup(title: string, lines: string[]): HTMLElement {
  const root = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = title;
  root.appendChild(strong);
  for (const line of lines) {
    const p = document.createElement('div');
    p.textContent = line;
    root.appendChild(p);
  }
  return root;
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function CrisisMapInner({ incident, districts, resources, coverageLabel, aqi = [], showAqi = false }: CrisisMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const aqiRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { center: [25.5, 73.5], zoom: 5, zoomControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    aqiRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const t = setTimeout(() => map.invalidateSize(), 150);
    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      aqiRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group) return;
    group.clearLayers();

    if (incident) {
      const circle = L.circle([incident.lat, incident.lon], {
        radius: incident.impact_radius_km * 1000,
        color: COLORS.incident,
        weight: 2,
        dashArray: '6 6',
        fillOpacity: 0.04,
      })
        .bindPopup(popup(incident.title, [`Drill · impact area ${incident.impact_radius_km} km`]))
        .addTo(group);
      map.flyToBounds(circle.getBounds(), { padding: [20, 20], animate: !prefersReducedMotion(), duration: 0.6 });
    }

    for (const d of districts) {
      const color = d.has_gap ? COLORS.gap : COLORS.covered;
      L.circleMarker([d.centroid_lat, d.centroid_lon], {
        radius: 9,
        color,
        weight: 3,
        fillColor: '#ffffff',
        fillOpacity: 1,
      })
        .bindTooltip(`${d.name}${d.has_gap ? ' — no cover' : ''}`, { direction: 'top', offset: [0, -8], className: 'cg-label' })
        .bindPopup(
          popup(d.name, [
            `${d.admin_level_1} · ${d.authority_body}`,
            `Population ${num(d.population)} (${d.population_source})`,
            d.has_gap ? `No verified ${coverageLabel} nearby` : `${d.covering_count} verified ${coverageLabel} site(s)`,
          ]),
        )
        .addTo(group);
    }

    for (const r of resources) {
      const usable = r.is_usable;
      L.circleMarker([r.lat, r.lon], {
        radius: 5,
        color: usable ? COLORS.resource : COLORS.stale,
        weight: 2,
        dashArray: usable ? undefined : '2 2',
        fillColor: usable ? COLORS.resource : '#ffffff',
        fillOpacity: usable ? 0.9 : 1,
      })
        .bindPopup(
          popup(r.name, [
            `${CATEGORY_LABEL[r.category]} · ${RESOURCE_STATUS_LABEL[r.status]}`,
            r.capacity_total != null ? `Capacity ${r.capacity_available ?? '?'} of ${r.capacity_total} ${r.capacity_unit ?? ''}` : '',
            r.is_stale ? `Not checked for ${r.age_hours != null ? Math.round(r.age_hours) : '?'} h — needs re-check` : 'Recently checked',
          ].filter(Boolean)),
        )
        .addTo(group);
    }
  }, [incident, districts, resources, coverageLabel]);

  useEffect(() => {
    const map = mapRef.current;
    const group = aqiRef.current;
    if (!map || !group) return;

    type Station = { lat: number; lon: number; r: (typeof aqi)[number]['reading'] };
    const stations: Station[] = [];
    const seen = new Set<string>();
    for (const d of aqi) {
      const r = d.reading;
      if (r.aqi === null || r.station_lat === null || r.station_lon === null) continue;
      const key = `${r.station_lat},${r.station_lon}`;
      if (seen.has(key)) continue;
      seen.add(key);
      stations.push({ lat: r.station_lat, lon: r.station_lon, r });
    }
    stations.sort((a, b) => (b.r.aqi ?? 0) - (a.r.aqi ?? 0));

    // Stations that would overlap on screen are merged into one marker showing the worst reading.
    const draw = () => {
      group.clearLayers();
      if (!showAqi) return;
      const groups: Array<{ pt: L.Point; items: Station[] }> = [];
      for (const st of stations) {
        const pt = map.latLngToLayerPoint([st.lat, st.lon]);
        const g = groups.find((grp) => grp.pt.distanceTo(pt) < 40);
        if (g) g.items.push(st);
        else groups.push({ pt, items: [st] });
      }
      for (const { items } of groups) {
        const top = items[0].r;
        const m = AQI_META[top.category];
        const el = document.createElement('div');
        el.className = 'cg-aqi-marker';
        el.style.background = m.color;
        el.style.color = m.fg;
        el.textContent = items.length > 1 ? `${top.aqi}+` : String(top.aqi);
        const lines = [m.advice];
        for (const st of items) {
          lines.push(`${st.r.station_name ?? 'Station'}: AQI ${st.r.aqi} (${AQI_META[st.r.category].label}), ${ageLabel(st.r.observed_at)}`);
        }
        L.marker([items[0].lat, items[0].lon], {
          icon: L.divIcon({ html: el, className: '', iconSize: [38, 22], iconAnchor: [19, 11] }),
          keyboard: true,
          title: `Air quality ${top.aqi}, ${m.label}${items.length > 1 ? `, worst of ${items.length} stations` : ''}`,
          zIndexOffset: 1000 + (top.aqi ?? 0),
        })
          .bindPopup(popup(items.length > 1 ? `Air quality: ${items.length} stations (worst first)` : 'Air quality', lines))
          .addTo(group);
      }
    };
    draw();
    map.on('zoomend', draw);
    return () => {
      map.off('zoomend', draw);
    };
  }, [aqi, showAqi]);

  return (
    <figure className="overflow-hidden rounded-lg border border-line bg-surface">
      <div
        ref={containerRef}
        role="region"
        aria-label={incident ? `Map of ${incident.title}. The same information is listed in the steps.` : 'Map'}
        className="h-[420px] w-full"
      />
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-3 py-2 text-xs text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-3 rounded-full border-[3px]" style={{ borderColor: COLORS.gap }} /> District without {coverageLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-3 rounded-full border-[3px]" style={{ borderColor: COLORS.covered }} /> District covered
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS.resource }} /> Resource (checked)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full border-2 border-dashed" style={{ borderColor: COLORS.stale }} /> Resource (needs re-check)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-3 w-5 rounded-full border-2 border-dashed" style={{ borderColor: COLORS.incident }} /> Impact area
        </span>
        {showAqi && (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="cg-aqi-marker" style={{ background: AQI_META.unhealthy.color, color: '#fff', width: 26, height: 16, fontSize: 9 }}>
              AQI
            </span>
            Air quality station (live)
          </span>
        )}
      </figcaption>
    </figure>
  );
}
