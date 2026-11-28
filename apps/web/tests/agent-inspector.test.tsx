import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AgentInspector } from '@/components/AgentInspector';
import { popup } from '@/components/CrisisMapInner';
import { modelLabel, timeAgo, dueIn } from '@/lib/format';
import { run } from './fixtures';

describe('agent details', () => {
  it('is collapsed by default and says which steps used AI', () => {
    render(
      <AgentInspector
        runs={[
          run({ agent_name: 'gis_risk' }),
          run({ agent_name: 'impact_assessment', model_name: 'gemini:gemini-2.5-flash', tokens_in: 120, tokens_out: 30, uncertainty: 'high' }),
        ]}
      />,
    );
    const summary = screen.getByText(/How this was worked out \(2 steps, 1 used AI\)/);
    expect(summary.closest('details')).not.toHaveAttribute('open');
    fireEvent.click(summary);
    expect(screen.getByText(/Gemini \(gemini-2.5-flash\)/)).toBeInTheDocument();
    expect(screen.getByText('high uncertainty')).toBeInTheDocument();
    expect(screen.getByText('Tokens used: 150')).toBeInTheDocument();
  });

  it('renders nothing when there are no runs', () => {
    const { container } = render(<AgentInspector runs={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('map popups', () => {
  it('treats names as text, never HTML', () => {
    const el = popup('<img src=x onerror=alert(1)>', ['<b>bold</b>']);
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('b')).toBeNull();
    expect(el.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});

describe('formatting', () => {
  it('labels models honestly', () => {
    expect(modelLabel('gemini_fallback:deterministic-template')).toBe('Rules (AI not used)');
    expect(modelLabel('google-ortools:cbc')).toBe('OR-Tools optimiser');
  });

  it('writes times in plain words', () => {
    const now = Date.parse('2026-11-27T12:00:00Z');
    expect(timeAgo('2026-11-27T10:00:00Z', now)).toBe('2 h ago');
    expect(dueIn('2026-11-27T11:30:00Z', now)).toEqual({ text: '30 min overdue', overdue: true });
  });
});
