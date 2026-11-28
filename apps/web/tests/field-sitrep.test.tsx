import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FieldWorkPanel } from '@/components/FieldWorkPanel';
import { AdvisoryPanel, SitRepPanel } from '@/components/SitRepPanel';
import { ApiError } from '@/lib/api';
import { mission } from './fixtures';
import type { AdvisoryPayload, Recommendation, SitRep } from '@/lib/types';

vi.mock('@/lib/api', async (orig) => {
  const actual = await orig<typeof import('@/lib/api')>();
  return { ...actual, api: { ...actual.api, missionStatus: vi.fn(), submitEvidence: vi.fn() } };
});
import { api } from '@/lib/api';
import { syncQueue, type QueuedAction } from '@/lib/offlineQueue';

describe('field work (coordinator view)', () => {
  it('shows check-in codes and requires a note to decide on a flagged check-in', async () => {
    const onReview = vi.fn().mockResolvedValue(undefined);
    render(
      <FieldWorkPanel
        canAct
        onReview={onReview}
        missions={[
          mission({ check_in_code: 'CG-ABC234' }),
          mission({ id: 'm2', title: 'Station ambulance', status: 'flagged', last_issues: ['Check-in code did not match'] }),
        ]}
      />,
    );
    expect(screen.getByText('CG-ABC234')).toBeInTheDocument();
    expect(screen.getByText(/Check-in code did not match/)).toBeInTheDocument();
    const accept = screen.getByRole('button', { name: 'Accept as done' });
    expect(accept).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Your decision note'), { target: { value: 'Confirmed by phone' } });
    fireEvent.click(accept);
    await waitFor(() => expect(onReview).toHaveBeenCalledWith('m2', 'confirm', 'Confirmed by phone'));
  });
});

const sitrep: SitRep = {
  created_at: new Date().toISOString(),
  title: 'Situation report',
  summary: '1 of 2 actions are complete and verified.',
  summary_written_by: 'rules',
  verified_completions: [{ id: 'm1', title: 'Open Lyari cooling centre', district: 'Karachi South', verified_by: 'On-site check-in (code + location)' }],
  flagged: [{ id: 'm2', title: 'Station ambulance', district: 'Malir', issues: ['Location typed in by hand'] }],
  in_progress: [],
  unresolved_needs: [{ district: 'Karachi Central', population: 3822325, reason: 'x' }],
  data_quality_caveats: ['All incident data in this report is a simulated drill.'],
  metrics: { total_missions: 2, completed: 1, flagged: 1, in_progress: 0, not_started: 0, unresolved_districts: 1, stale_resources: 3, median_response_minutes: 42 },
};

describe('situation report', () => {
  it('lists verified completions, open items and data limits', () => {
    render(<SitRepPanel sitrep={sitrep} runs={[]} />);
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    expect(screen.getByText('Open Lyari cooling centre')).toBeInTheDocument();
    expect(screen.getByText(/Location typed in by hand/)).toBeInTheDocument();
    expect(screen.getByText('Karachi Central')).toBeInTheDocument();
    expect(screen.getByText(/simulated drill/)).toBeInTheDocument();
    expect(screen.getByText(/Written by rules/)).toBeInTheDocument();
  });
});

const advisory: Recommendation<AdvisoryPayload> = {
  id: 'adv-1', incident_id: 'inc-1', type: 'advisory', status: 'pending', reviewed_by: null, reviewed_at: null, review_notes: null,
  created_at: '2026-11-27T10:00:00Z',
  payload: {
    hazard: 'flood', area: 'Dadu (Sindh)', places: [],
    drafts: [
      { lang: 'en', language: 'English', dir: 'ltr', text: '[DRILL] Flood danger in Dadu.', source: 'template' },
      { lang: 'ur', language: 'Urdu', dir: 'rtl', text: '[مشق] سیلاب کا خطرہ', source: 'template' },
    ],
    notes: ['Sindhi needs the AI model to translate.'],
    review_note: 'Check every translation with a native speaker before release.',
  },
};

describe('public advisory', () => {
  it('uses accessible tabs and marks language and direction on the text', () => {
    render(<AdvisoryPanel advisory={advisory} runs={[]} canAct onDecide={vi.fn()} />);
    const en = screen.getByRole('tab', { name: 'English' });
    expect(en).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(en, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Urdu' })).toHaveAttribute('aria-selected', 'true');
    const text = screen.getByText('[مشق] سیلاب کا خطرہ');
    expect(text).toHaveAttribute('lang', 'ur');
    expect(text).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText(/Sindhi needs the AI model/)).toBeInTheDocument();
  });

  it('releases only through an explicit approval', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(<AdvisoryPanel advisory={advisory} runs={[]} canAct onDecide={onDecide} />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve and release' }));
    await waitFor(() => expect(onDecide).toHaveBeenCalledWith('adv-1', { action: 'approve' }));
  });
});

describe('offline queue', () => {
  const item = (id: string, kind: QueuedAction['kind'] = 'status'): QueuedAction => ({
    id, kind, missionId: 'm1', missionTitle: 'Mission', payload: kind === 'status' ? { status: 'accepted' } : {}, queuedAt: '',
  });

  it('stops when still offline and keeps everything not sent', async () => {
    vi.mocked(api.missionStatus).mockResolvedValueOnce({} as never).mockRejectedValueOnce(new ApiError(0, 'offline'));
    const { result, remaining } = await syncQueue([item('a'), item('b'), item('c')]);
    expect(result).toMatchObject({ sent: 1, stoppedOffline: true });
    expect(remaining.map((r) => r.id)).toEqual(['b', 'c']);
  });

  it('reports items the server rejects instead of claiming success', async () => {
    vi.mocked(api.submitEvidence).mockRejectedValueOnce(new ApiError(409, 'Mark the mission as "Arrived" before checking in.'));
    const { result, remaining } = await syncQueue([item('x', 'evidence')]);
    expect(result.sent).toBe(0);
    expect(result.failed).toHaveLength(1);
    expect(remaining[0].error).toMatch(/Arrived/);
  });
});
