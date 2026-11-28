'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { ROLE_HINT, ROLE_LABEL } from '@/lib/format';
import { navFor } from '@/lib/nav';
import { LogoMark } from './Logo';
import { Button, Modal } from './ui';

export const TOUR_EVENT = 'cg:tour';
const doneKey = (id: string) => `cg_tour_done_${id}`;

/** Open the welcome tour from anywhere (e.g. the user menu). */
export function openTour() {
  window.dispatchEvent(new Event(TOUR_EVENT));
}

/**
 * Three short screens for first-time visitors: who you are here, what each
 * module does, and how work moves through the system. Shown once per account
 * on the dashboard; reopen it from the name menu.
 */
export function Onboarding() {
  const { user } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const show = () => {
      setStep(0);
      setOpen(true);
    };
    window.addEventListener(TOUR_EVENT, show);
    return () => window.removeEventListener(TOUR_EVENT, show);
  }, []);

  useEffect(() => {
    if (!user || pathname !== '/dashboard') return;
    try {
      if (window.localStorage.getItem(doneKey(user.id)) !== '1') setOpen(true);
    } catch {
      /* storage blocked: skip the tour */
    }
  }, [user, pathname]);

  if (!user) return null;

  function finish() {
    try {
      window.localStorage.setItem(doneKey(user!.id), '1');
    } catch {
      /* ignore */
    }
    setOpen(false);
  }

  const items = navFor(user.role);
  const steps = [
    {
      title: `Welcome to CrisisGrid, ${user.display_name.split(' ')[0]}`,
      body: (
        <div className="space-y-4">
          <div className="flex items-center gap-4 rounded-xl bg-gradient-to-br from-[#eaf1fd] to-[#f6f9ff] p-4">
            <LogoMark size={52} />
            <div>
              <p className="text-sm text-ink-2">You are signed in as</p>
              <p className="text-lg font-semibold text-ink">{ROLE_LABEL[user.role]}</p>
              <p className="text-sm text-ink-2">{ROLE_HINT[user.role]}</p>
            </div>
          </div>
          <p className="text-sm text-ink-2">
            CrisisGrid helps district control rooms in Pakistan and India plan and run disaster-response drills, and helps the whole team
            work together: assign tasks, chat, keep a personal to-do list and draft emails with AI.
          </p>
          {user.role === 'member' && (
            <p className="rounded-md bg-warn-soft px-3 py-2 text-sm text-ink">
              New accounts start as <strong>Team member</strong>. The founder can give you a response role (coordinator, field responder or
              auditor) from the People page.
            </p>
          )}
        </div>
      ),
    },
    {
      title: 'What you can do here',
      body: (
        <ul className="grid gap-2 sm:grid-cols-2">
          {items.map((n) => (
            <li key={n.href} className="flex gap-3 rounded-lg border border-line p-3">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <n.icon className="h-5 w-5" aria-hidden />
              </span>
              <span>
                <span className="block text-sm font-semibold text-ink">{n.label}</span>
                <span className="block text-xs text-ink-2">{n.tip}</span>
              </span>
            </li>
          ))}
        </ul>
      ),
    },
    {
      title: 'How work moves',
      body: (
        <div className="space-y-3 text-sm text-ink-2">
          <ol className="space-y-2">
            {[
              'A coordinator or the founder assigns a task to a real team member. They get a notification at once.',
              'The assignee moves it to In progress, posts updates, then sends it Under review.',
              'The person who set it checks the work and marks it Completed, or sends it back with a note.',
            ].map((t, i) => (
              <li key={t} className="flex gap-3">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-white">{i + 1}</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
          <p className="flex gap-2 rounded-md bg-ok-soft px-3 py-2 text-ink">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />
            Nothing reaches field teams or the public without a person approving it. AI drafts are always marked and always editable.
          </p>
          <p>
            Look for the <strong>?</strong> icons for short explanations. You can reopen this tour from the menu under your name.
          </p>
        </div>
      ),
    },
  ];
  const s = steps[step];

  return (
    <Modal open={open} onClose={finish} title={s.title} wide>
      {s.body}
      <div className="mt-5 flex items-center justify-between gap-2">
        <div className="flex gap-1.5" aria-label={`Step ${step + 1} of ${steps.length}`}>
          {steps.map((_, i) => (
            <span key={i} className={`h-1.5 w-6 rounded-full transition-colors ${i <= step ? 'bg-accent' : 'bg-line'}`} />
          ))}
        </div>
        <div className="flex gap-2">
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep(step - 1)}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> Back
            </Button>
          ) : (
            <Button variant="ghost" onClick={finish}>
              Skip
            </Button>
          )}
          {step < steps.length - 1 ? (
            <Button variant="primary" onClick={() => setStep(step + 1)}>
              Next <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          ) : (
            <Button variant="primary" onClick={finish}>
              <CheckCircle2 className="h-4 w-4" aria-hidden /> Get started
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
