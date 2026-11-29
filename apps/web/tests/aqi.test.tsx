import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { api } from '@/lib/api';
import { AQI_META, ageLabel, pm25Trend, type AqiCity, type AqiReading } from '@/lib/aqi';
import { AqiHighlight } from '@/components/AqiHighlight';
import { AqiPanel } from '@/components/AqiPanel';

function reading(aqi: number | null, extra: Partial<AqiReading> = {}): AqiReading {
  const category =
    aqi === null ? 'unknown' : aqi <= 50 ? 'good' : aqi <= 100 ? 'moderate' : aqi <= 150 ? 'sensitive' : aqi <= 200 ? 'unhealthy' : aqi <= 300 ? 'very_unhealthy' : 'hazardous';
  return {
    aqi,
    category,
    dominant_pollutant: 'pm25',
    pm25: aqi,
    pm10: null,
    temp_c: 15,
    humidity: 60,
    station_name: 'Station',
    station_lat: 1,
    station_lon: 1,
    station_distance_km: 3,
    observed_at: new Date().toISOString(),
    stale: false,
    forecast_pm25: [],
    error: null,
    ...extra,
  };
}

const city = (id: string, name: string, country_code: 'IN' | 'PK', r: AqiReading): AqiCity => ({ id, name, country_code, region: '', reading: r });

const CITIES = [
  city('mumbai', 'Mumbai', 'IN', reading(95)),
  city('delhi', 'Delhi', 'IN', reading(342, { forecast_pm25: [{ day: '2026-11-27', pm25_avg: 200, pm25_max: 250 }, { day: '2026-11-28', pm25_avg: 260, pm25_max: 300 }] })),
  city('patna', 'Patna', 'IN', reading(210, { stale: true, observed_at: new Date(Date.now() - 6 * 3_600_000).toISOString() })),
  city('chennai', 'Chennai', 'IN', reading(null)),
  city('lahore', 'Lahore', 'PK', reading(410)),
];

function mockCities(configured = true) {
  return vi.spyOn(api, 'aqiCities').mockResolvedValue({
    configured,
    source: { name: 'World Air Quality Index Project', url: 'https://aqicn.org', scale: 'US EPA AQI' },
    fetched_at: new Date().toISOString(),
    cities: configured ? CITIES : [],
  });
}

describe('air quality helpers', () => {
  it('formats ages and forecast trends', () => {
    expect(ageLabel(new Date(Date.now() - 30 * 60000).toISOString())).toBe('30 min ago');
    expect(ageLabel(null)).toBe('time unknown');
    expect(pm25Trend(CITIES[1].reading)).toBe('worse');
    expect(pm25Trend(CITIES[0].reading)).toBeNull();
  });

  it('always pairs a colour with a word and readable text colour', () => {
    for (const m of Object.values(AQI_META)) {
      expect(m.label.length).toBeGreaterThan(0);
      expect(m.fg).toMatch(/^#/);
    }
  });
});

describe('dashboard air-quality board', () => {
  it('shows India first, worst city on top, with advice and a count', async () => {
    mockCities();
    render(<AqiHighlight />);
    expect(await screen.findByText('Worst Indian city now')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Indian cities, worst first' });
    const names = within(list).getAllByRole('listitem').map((li) => li.textContent);
    expect(names[0]).toContain('Delhi');
    expect(names.at(-1)).toContain('Chennai');
    expect(names.some((n) => n?.includes('Lahore'))).toBe(false);
    expect(screen.getByText(AQI_META.hazardous.advice)).toBeInTheDocument();
    expect(screen.getByText('2 of 3 Indian cities are unhealthy or worse.')).toBeInTheDocument();
    expect(screen.getByText('Worse tomorrow')).toBeInTheDocument();
    expect(screen.getByText(/Old reading/)).toBeInTheDocument();
  });

  it('switches country and can be collapsed to one line', async () => {
    mockCities();
    render(<AqiHighlight />);
    await screen.findByText('Worst Indian city now');
    fireEvent.click(screen.getByRole('radio', { name: 'Pakistan' }));
    expect(screen.getByText('Worst Pakistani city now')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hide air quality' }));
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getByText(/Worst:/)).toHaveTextContent('Lahore 410');
    expect(window.localStorage.getItem('cg_aqi_collapsed')).toBe('1');
  });

  it('headlines a current reading over a higher old one, and labels an old headline', async () => {
    const old = { stale: true, observed_at: new Date(Date.now() - 6 * 3_600_000).toISOString() };
    mockCities().mockResolvedValue({
      configured: true,
      source: { name: 'World Air Quality Index Project', url: 'https://aqicn.org', scale: 'US EPA AQI' },
      fetched_at: new Date().toISOString(),
      cities: [city('patna', 'Patna', 'IN', reading(400, old)), city('delhi', 'Delhi', 'IN', reading(160)), city('lahore', 'Lahore', 'PK', reading(300, old))],
    });
    render(<AqiHighlight />);
    await screen.findByText('Worst Indian city now');
    fireEvent.click(screen.getByRole('button', { name: 'Hide air quality' }));
    expect(screen.getByText(/Worst:/)).toHaveTextContent('Delhi 160');
    expect(screen.getByText(/Worst:/)).not.toHaveTextContent('Old reading');

    // Nothing current in Pakistan: the old reading is still shown, and says so.
    fireEvent.click(screen.getByRole('button', { name: 'Show air quality' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Pakistan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide air quality' }));
    expect(screen.getByText(/Worst:/)).toHaveTextContent(/Lahore 300.*Old reading/);
  });

  it('explains how to switch it on when no token is set', async () => {
    mockCities(false);
    render(<AqiHighlight />);
    expect(await screen.findByText(/Add a free aqicn.org token/)).toBeInTheDocument();
  });
});

describe('area air-quality panel', () => {
  it('flags unhealthy districts and distant stations', () => {
    render(
      <AqiPanel
        error={null}
        districts={[
          { id: 'in-jaipur', name: 'Jaipur', country_code: 'IN', admin_level_1: 'Rajasthan', centroid_lat: 0, centroid_lon: 0, reading: reading(180) },
          { id: 'in-barmer', name: 'Barmer', country_code: 'IN', admin_level_1: 'Rajasthan', centroid_lat: 0, centroid_lon: 0, reading: reading(90, { station_distance_km: 140 }) },
        ]}
      />,
    );
    expect(screen.getByText(/Jaipur has unhealthy air/)).toBeInTheDocument();
    expect(screen.getByText(/Nearest station is 140 km away/)).toBeInTheDocument();
  });
});
