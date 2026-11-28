import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { computeSteps, WorkflowBar } from '@/components/WorkflowBar';
import { IncidentPanel } from '@/components/IncidentPanel';
import { SimulationTag } from '@/components/ui';
import { mission, overview, plan } from './fixtures';
import type { Assessment } from '@/lib/types';

const assessment = { districts_affected: 7, districts_with_gap: 3 } as Assessment;

describe('response steps', () => {
  it('starts with Assess as the only action', () => {
    const steps = computeSteps(overview());
    expect(steps.map((s) => s.state)).toEqual(['action', 'todo', 'todo', 'todo', 'todo']);
  });

  it('asks for approval when a plan is pending, and for review when a check-in is flagged', () => {
    let steps = computeSteps(overview({ assessment, plan: plan('pending') }));
    expect(steps[0]).toMatchObject({ state: 'done', status: '3 of 7 districts uncovered' });
    expect(steps[1]).toMatchObject({ state: 'action', status: 'Waiting for your approval' });

    steps = computeSteps(
      overview({ assessment, plan: plan('approved'), missions: [mission({ status: 'flagged' }), mission({ id: 'm2', status: 'completed' })] }),
    );
    expect(steps[1].state).toBe('done');
    expect(steps[2]).toMatchObject({ state: 'action', status: '1 check-in to review' });
  });

  it('renders the step strip as an ordered, labelled list with jump links', () => {
    render(<WorkflowBar steps={computeSteps(overview({ assessment }))} />);
    const nav = screen.getByRole('navigation', { name: 'Response steps' });
    expect(nav.querySelectorAll('li')).toHaveLength(5);
    expect(screen.getByText('Step 1, done')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Plan/ })).toHaveAttribute('href', '#step-plan');
  });
});

describe('simulation label', () => {
  it('is always visible text, not colour alone', () => {
    render(<SimulationTag />);
    expect(screen.getByTestId('simulation-tag')).toHaveTextContent('Drill — simulated data');
  });
});

describe('incident list', () => {
  const incidents = [overview().incident, { ...overview().incident, id: 'inc-2', title: 'Odisha cyclone', pending_reviews: 2 }];

  it('marks the selected incident and shows items to review', () => {
    render(<IncidentPanel incidents={incidents} selectedId="inc-1" canCreate onSelect={vi.fn()} onCreate={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Karachi heatwave/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('2 to review')).toBeInTheDocument();
  });

  it('hides "New" for read-only users', () => {
    render(<IncidentPanel incidents={incidents} selectedId={null} canCreate={false} onSelect={vi.fn()} onCreate={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'New' })).not.toBeInTheDocument();
  });

  it('validates the new incident form before sending', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(<IncidentPanel incidents={[]} selectedId={null} canCreate onSelect={vi.fn()} onCreate={onCreate} />);
    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create drill' }));
    expect(screen.getByText('Give the incident a short name.')).toBeInTheDocument();
    expect(screen.getByLabelText('Latitude')).toHaveAttribute('aria-invalid', 'true');
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Hyderabad heatwave' } });
    fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '25.39' } });
    fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '68.37' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create drill' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect(onCreate.mock.calls[0][0]).toMatchObject({ title: 'Hyderabad heatwave', lat: 25.39, lon: 68.37, country_code: 'PK', admin_level_1: 'Sindh' });
  });
});
