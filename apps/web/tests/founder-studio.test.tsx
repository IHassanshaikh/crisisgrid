import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider } from '@/lib/auth';
import FounderPage from '@/app/founder/page';
import LoginPage from '@/app/login/page';
import type { FounderPayload, User } from '@/lib/types';
import { router } from './setup';

vi.mock('@/lib/api', async (orig) => {
  const actual = await orig<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      founderLatest: vi.fn(),
      founderRun: vi.fn(),
      districts: vi.fn(),
      review: vi.fn(),
      demoAccounts: vi.fn(),
      login: vi.fn(),
    },
  };
});
import { api } from '@/lib/api';

function signInAs(user: User) {
  window.localStorage.setItem(
    'cg_session_v2',
    JSON.stringify({ token: 'tok_1234567890abcdefghij', expires_at: new Date(Date.now() + 3600_000).toISOString(), user }),
  );
}

const founder: User = { id: 'u-founder', username: 'founder', display_name: 'Sara Iqbal', role: 'founder', team: null };

const payload = {
  country_code: 'PK',
  district: 'Malir',
  market: { district: 'Malir', admin_level_1: 'Sindh', population: 2432248, population_source: 'PBS Census 2023', vulnerability_index: 7.8, has_cooling_gap: true, other_gap_districts: [] },
  partners: [{ name: 'Edhi Foundation', type: 'Ambulance network', coverage: 'Nationwide', status: 'Needs manual verification', unknown: [], possible_role: '' }],
  feasibility: { currency: 'PKR', estimated_total: 1260000, duration_weeks: 6, breakdown: [], assumptions: [] },
  pilot_plan: { name: '6-week heat resilience pilot — Malir', phases: [], success_measures: [], risks: [] },
  outreach_draft: { subject: 'Heat resilience pilot in Malir', body: 'Dear Edhi Foundation team', recipient: 'Edhi Foundation', written_by: 'rules' },
  disclosure: { models_used: ['rules', 'fallback:deterministic-template'], agent_steps: 6, ai_calls: 0, tokens_in: 0, tokens_out: 0, runtime_ms: 20, cost: 'Free.' },
  time_saved: { manual_estimate_minutes: 1065, tool_runtime_minutes: 0, human_review_minutes: 20, estimated_minutes_saved: 1045, note: 'Manual time is a declared estimate, not a measurement.' },
  responsible_ai: ['Nothing is sent without founder approval.'],
} as unknown as FounderPayload;

describe('founder studio', () => {
  it('runs research and lets the founder approve the draft', async () => {
    signInAs(founder);
    vi.mocked(api.founderLatest).mockResolvedValue({ recommendation: null, agent_runs: [] });
    vi.mocked(api.districts).mockResolvedValue({ hazard: 'heatwave', districts: [{ id: 'pk-malir', name: 'Malir', admin_level_1: 'Sindh', has_gap: true } as never] });
    const rec = { id: 'rec-f', incident_id: null, type: 'founder_outreach' as const, status: 'pending' as const, reviewed_by: null, reviewed_at: null, review_notes: null, created_at: '', payload };
    vi.mocked(api.founderRun).mockResolvedValue({ recommendation: rec, agent_runs: [] });
    vi.mocked(api.review).mockResolvedValue({} as never);

    render(
      <AuthProvider>
        <FounderPage />
      </AuthProvider>,
    );
    await screen.findByRole('option', { name: /Malir, Sindh — no cooling cover/ });
    fireEvent.click(screen.getByRole('button', { name: 'Run research' }));
    await screen.findByText('Target: Malir, Sindh');
    expect(api.founderRun).toHaveBeenCalledWith('PK', 'Malir');
    expect(screen.getByText('Verify first')).toBeInTheDocument();
    expect(screen.getByText(/declared estimate/)).toBeInTheDocument();
    expect(screen.getByText(/Rules \(AI not used\)/)).toBeInTheDocument();

    vi.mocked(api.founderLatest).mockResolvedValue({ recommendation: { ...rec, status: 'approved' }, agent_runs: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Approve draft' }));
    await waitFor(() => expect(api.review).toHaveBeenCalledWith('rec-f', { action: 'approve' }));
    await screen.findByText(/does not send email/);
  });

  it('sends other roles back to their own area', async () => {
    signInAs({ ...founder, role: 'field_responder' });
    render(
      <AuthProvider>
        <FounderPage />
      </AuthProvider>,
    );
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
  });
});

describe('sign-in', () => {
  it('fills a demo account and routes by role', async () => {
    vi.mocked(api.demoAccounts).mockResolvedValue({
      accounts: [{ username: 'field', display_name: 'Bilal Ahmed', role: 'field_responder' }],
      default_password: 'crisisgrid-demo',
    });
    vi.mocked(api.login).mockResolvedValue({
      token: 'tok_1234567890abcdefghij',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      user: { id: 'u-field', username: 'field', display_name: 'Bilal Ahmed', role: 'field_responder', team: null },
    });
    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Use Field responder account' }));
    expect(screen.getByLabelText('Username or email')).toHaveValue('field');
    expect(screen.getByLabelText('Password')).toHaveValue('crisisgrid-demo');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
    expect(api.login).toHaveBeenCalledWith('field', 'crisisgrid-demo');
  });

  it('explains missing fields instead of calling the server', async () => {
    vi.mocked(api.demoAccounts).mockResolvedValue({ accounts: [], default_password: null });
    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your username or email.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(api.login).not.toHaveBeenCalled();
  });

  it('no longer shows the air-quality board on the sign-in page', async () => {
    vi.mocked(api.demoAccounts).mockResolvedValue({ accounts: [], default_password: null });
    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>,
    );
    expect(screen.queryByText(/air quality/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup');
  });
});
