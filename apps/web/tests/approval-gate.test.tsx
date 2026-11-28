import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApprovalGatePanel } from '@/components/ApprovalGatePanel';
import { plan } from './fixtures';

const ok = () => vi.fn().mockResolvedValue({ created: 2, skipped: [] });

describe('human approval gate', () => {
  it('approves the whole plan', async () => {
    const onDecide = ok();
    render(<ApprovalGatePanel plan={plan()} runs={[]} canAct onDecide={onDecide} />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve all actions' }));
    await waitFor(() => expect(onDecide).toHaveBeenCalledWith('rec-1', { action: 'approve' }));
  });

  it('sends only the ticked actions as an edit', async () => {
    const onDecide = ok();
    render(<ApprovalGatePanel plan={plan()} runs={[]} canAct onDecide={onDecide} />);
    fireEvent.click(screen.getByLabelText(/Station Ambulance KS-1/));
    fireEvent.click(screen.getByRole('button', { name: 'Approve 1 action' }));
    await waitFor(() => expect(onDecide).toHaveBeenCalledWith('rec-1', { action: 'edit', missions: [{ resource_id: 'r1' }] }));
  });

  it('needs a reason before rejecting', async () => {
    const onDecide = ok();
    render(<ApprovalGatePanel plan={plan()} runs={[]} canAct onDecide={onDecide} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject plan' }));
    const confirm = screen.getByRole('button', { name: 'Confirm reject' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Why are you rejecting this plan?'), { target: { value: 'Wrong district' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(onDecide).toHaveBeenCalledWith('rec-1', { action: 'reject', review_notes: 'Wrong district' }));
  });

  it('shows urgent actions with a text label', () => {
    render(<ApprovalGatePanel plan={plan()} runs={[]} canAct onDecide={ok()} />);
    expect(screen.getAllByText('Urgent')).toHaveLength(1);
  });

  it('gives read-only users no decision controls', () => {
    render(<ApprovalGatePanel plan={plan()} runs={[]} canAct={false} onDecide={ok()} />);
    expect(screen.queryByRole('button', { name: /Approve/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('folds the action list away once decided', () => {
    render(<ApprovalGatePanel plan={plan('approved')} runs={[]} canAct onDecide={ok()} />);
    expect(screen.getByText(/^Approved/)).toBeInTheDocument();
    expect(screen.getByText('Show the 2 actions in this plan')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approve/ })).not.toBeInTheDocument();
  });
});
