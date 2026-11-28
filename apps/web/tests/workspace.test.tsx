import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AuthProvider } from '@/lib/auth';
import SignupPage from '@/app/signup/page';
import TodoPage from '@/app/todo/page';
import EmailAgentPage from '@/app/email/page';
import ContactPage from '@/app/contact/page';
import { Footer } from '@/components/Footer';
import { navFor } from '@/lib/nav';
import { validateSignup } from '@/lib/validation';
import type { User } from '@/lib/types';
import { router } from './setup';

vi.mock('@/lib/api', async (orig) => {
  const actual = await orig<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      register: vi.fn(),
      todos: vi.fn(),
      createTodo: vi.fn(),
      updateTodo: vi.fn(),
      deleteTodo: vi.fn(),
      generateEmail: vi.fn(),
      emailDrafts: vi.fn(),
      saveEmailDraft: vi.fn(),
      notifications: vi.fn(),
      unreadMessages: vi.fn(),
    },
  };
});
import { api, ApiError } from '@/lib/api';

const member: User = { id: 'u-n', username: 'nadia', display_name: 'Nadia Shah', role: 'member', team: null };
function signInAs(user: User) {
  window.localStorage.setItem(
    'cg_session_v2',
    JSON.stringify({ token: 'tok_1234567890abcdefghij', expires_at: new Date(Date.now() + 3600_000).toISOString(), user }),
  );
}
const wrap = (ui: React.ReactElement) => render(<AuthProvider>{ui}</AuthProvider>);

describe('navigation by role', () => {
  it('gives every role the shared tools, and only their own work area', () => {
    const labels = (r: Parameters<typeof navFor>[0]) => navFor(r).map((n) => n.label);
    expect(labels('member')).toEqual(['Dashboard', 'Tasks', 'To-do', 'Chat', 'People', 'AI Email']);
    expect(labels('coordinator')).toContain('Response');
    expect(labels('field_responder')).toContain('Missions');
    expect(labels('founder')).toContain('Founder Studio');
    expect(labels('member')).not.toContain('Response');
    expect(navFor('founder').every((n) => n.tip.length > 20)).toBe(true);
  });
});

describe('sign-up', () => {
  it('validates every field before calling the server', () => {
    const e = validateSignup({ display_name: 'N', username: 'a b', email: 'nope', team: '', password: 'abc', confirm: 'x' });
    expect(Object.keys(e).sort()).toEqual(['confirm', 'display_name', 'email', 'password', 'username']);
    expect(validateSignup({ display_name: 'Nadia', username: 'nadia', email: 'n@x.org', team: '', password: 'letters1', confirm: 'letters1' })).toEqual({});
  });

  it('shows server field errors and creates the account', async () => {
    vi.mocked(api.register).mockRejectedValueOnce(
      new ApiError(409, 'That username is taken.', { fieldErrors: { username: ['That username is taken.'] } }),
    );
    wrap(<SignupPage />);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Nadia Shah' } });
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'nadia' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'nadia@example.org' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'heatwave2026' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'heatwave2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect((await screen.findAllByText('That username is taken.')).length).toBeGreaterThan(0);

    vi.mocked(api.register).mockResolvedValueOnce({ token: 'tok_1234567890abcdefghij', expires_at: new Date(Date.now() + 3600_000).toISOString(), user: member });
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'nadia2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Account created')).toBeInTheDocument();
    expect(api.register).toHaveBeenLastCalledWith({ display_name: 'Nadia Shah', username: 'nadia2', email: 'nadia@example.org', password: 'heatwave2026', team: undefined });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'), { timeout: 2000 });
  });
});

describe('personal to-do list', () => {
  it('adds, completes and lists items from the server', async () => {
    signInAs(member);
    const item = { id: 't1', title: 'Charge radio', notes: '', priority: 'high' as const, due_at: null, done: false, completed_at: null, created_at: '', updated_at: '' };
    vi.mocked(api.todos).mockResolvedValueOnce([]).mockResolvedValue([item]);
    vi.mocked(api.createTodo).mockResolvedValue(item);
    vi.mocked(api.updateTodo).mockResolvedValue({ ...item, done: true });
    wrap(<TodoPage />);
    expect(await screen.findByText('Nothing to do. Add something above.')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('What do you need to do?'), { target: { value: 'Charge radio' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(api.createTodo).toHaveBeenCalledWith({ title: 'Charge radio', notes: '', priority: 'medium', due_at: null }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Mark “Charge radio” done' }));
    await waitFor(() => expect(api.updateTodo).toHaveBeenCalledWith('t1', { done: true }));
  });

  it('will not add an empty item', async () => {
    signInAs(member);
    vi.mocked(api.todos).mockResolvedValue([]);
    wrap(<TodoPage />);
    await screen.findByText('Nothing to do. Add something above.');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Write what you need to do.')).toBeInTheDocument();
    expect(api.createTodo).not.toHaveBeenCalled();
  });
});

describe('AI email agent', () => {
  function fill() {
    fireEvent.change(screen.getByLabelText('Recipient'), { target: { value: 'Edhi Foundation' } });
    fireEvent.change(screen.getByLabelText('Purpose'), { target: { value: 'Ask for a call about a cooling pilot' } });
  }

  it('shows the live draft with its model, and lets the user edit, regenerate and save it', async () => {
    signInAs(member);
    vi.mocked(api.emailDrafts).mockResolvedValue([]);
    const out = { subject: 'Cooling pilot', body: 'Dear Edhi team,\n\nThanks.\n\nNadia', provider: 'gemini', model_name: 'gemini:gemini-2.5-flash', tokens_in: 200, tokens_out: 90, duration_ms: 4200, generated_at: new Date().toISOString() };
    vi.mocked(api.generateEmail).mockResolvedValue(out);
    vi.mocked(api.saveEmailDraft).mockResolvedValue({ ...out, id: 'd1', recipient: 'Edhi Foundation', purpose: '', context: '', tone: 'formal', instructions: '', created_at: '', updated_at: '' });
    wrap(<EmailAgentPage />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Generate email' }));
    expect(await screen.findByDisplayValue('Cooling pilot')).toBeInTheDocument();
    expect(screen.getByText(/Written by AI · Gemini \(gemini-2.5-flash\)/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Dear Edhi team, edited.' } });
    expect(screen.getByText(/edited by you/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Regenerate/ }));
    await waitFor(() => expect(api.generateEmail).toHaveBeenLastCalledWith(expect.objectContaining({ previous_body: 'Dear Edhi team, edited.' })));

    fireEvent.click(await screen.findByRole('button', { name: /Save draft/ }));
    await waitFor(() => expect(api.saveEmailDraft).toHaveBeenCalledWith(expect.objectContaining({ subject: 'Cooling pilot', model_name: 'gemini:gemini-2.5-flash' })));
    expect(await screen.findByText('Draft saved to your account.')).toBeInTheDocument();
  });

  it('never shows a fake draft when the AI is not configured', async () => {
    signInAs(member);
    vi.mocked(api.emailDrafts).mockResolvedValue([]);
    vi.mocked(api.generateEmail).mockRejectedValue(new ApiError(503, 'The AI model is not configured. Add GEMINI_API_KEY to .env.'));
    wrap(<EmailAgentPage />);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Generate email' }));
    expect(await screen.findByText('The AI model is not set up')).toBeInTheDocument();
    expect(screen.getAllByText(/GEMINI_API_KEY/).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('asks for a recipient and purpose first', async () => {
    signInAs(member);
    vi.mocked(api.emailDrafts).mockResolvedValue([]);
    wrap(<EmailAgentPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate email' }));
    expect(await screen.findByText('Who is this email to?')).toBeInTheDocument();
    expect(api.generateEmail).not.toHaveBeenCalled();
  });
});

describe('footer and contact', () => {
  it('links every required page', () => {
    render(<Footer />);
    const nav = screen.getByRole('navigation', { name: 'Footer' });
    for (const [name, href] of [
      ['Privacy Policy', '/privacy'],
      ['Terms and Conditions', '/terms'],
      ['About Us', '/about'],
      ['Contact Us', '/contact'],
    ]) {
      expect(within(nav).getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });

  it('makes the phone number and email clickable', () => {
    wrap(<ContactPage />);
    expect(screen.getByRole('link', { name: /\+92 310 1022778/ })).toHaveAttribute('href', 'tel:+923101022778');
    expect(screen.getByRole('link', { name: /hassanshaikh9717@gmail.com/ })).toHaveAttribute('href', 'mailto:hassanshaikh9717@gmail.com');
  });
});
