'use client';

import React from 'react';
import Link from 'next/link';
import { Bot, ClipboardList, HeartHandshake, MapPinned, MessagesSquare, ShieldCheck, Wind } from 'lucide-react';
import { InfoPage } from '@/components/InfoPage';

const PILLARS = [
  { icon: MapPinned, title: 'Assess', text: 'Which districts sit in the hazard area, which have no verified shelter or cooling centre, and which facility records can be trusted right now.' },
  { icon: ShieldCheck, title: 'Approve', text: 'An optimiser proposes a plan. A coordinator approves, trims or rejects it. Nothing reaches field teams or the public without a person deciding.' },
  { icon: ClipboardList, title: 'Coordinate', text: 'Team tasks with review, personal to-do lists, notifications and a shared directory keep everyone working on the right thing.' },
  { icon: MessagesSquare, title: 'Communicate', text: 'Live chat between team members, and an AI agent that drafts professional emails for partners and officials.' },
  { icon: Wind, title: 'Air quality', text: 'Live readings from public monitoring stations across India and Pakistan, because polluted air is a daily emergency.' },
  { icon: Bot, title: 'Honest AI', text: 'AI writes summaries, translations and email drafts. Each is labelled, checked, and editable. Numbers come from data and rules, not the model.' },
];

export default function AboutPage() {
  return (
    <InfoPage
      title="About CrisisGrid"
      intro="CrisisGrid helps district control rooms in Pakistan and India rehearse disaster response, and gives their teams one place to plan, assign and talk."
      wide
    >
      <h2>Why we built it</h2>
      <p>
        Heatwaves, floods and cyclones hit the same districts year after year. Response often depends on phone calls, spreadsheets and facility lists
        that are days out of date. CrisisGrid turns that into a clear, auditable workflow, and lets teams practise it before the real event.
      </p>

      <ul className="not-prose mt-6 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {PILLARS.map((p) => (
          <li key={p.title} className="cg-card m-0 rounded-xl border border-line bg-surface p-5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <p.icon className="h-5 w-5" aria-hidden />
            </span>
            <p className="mt-3 font-semibold text-ink">{p.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">{p.text}</p>
          </li>
        ))}
      </ul>

      <h2>What is real and what is simulated</h2>
      <ul>
        <li>District names, provinces and states, and populations are real (Pakistan Bureau of Statistics Census 2023; Census of India 2011).</li>
        <li>Every incident is a simulated drill, modelled on events such as the 2015 Karachi heatwave, the 2022 Sindh floods and Cyclone Fani (2019).</li>
        <li>Facility names, statuses and capacities are synthetic stand-ins, not real institutions.</li>
        <li>Weather and air-quality readings are live, from Open-Meteo and the World Air Quality Index Project.</li>
      </ul>

      <h2>Our principles</h2>
      <ul>
        <li>
          <strong>People decide.</strong> Plans, public advisories and outreach emails always need a human approval.
        </li>
        <li>
          <strong>Evidence before “done”.</strong> Field missions close only with an on-site check-in; team tasks close only after review.
        </li>
        <li>
          <strong>Everything is recorded.</strong> An append-only activity log shows who did what and when.
        </li>
      </ul>

      <p className="flex items-center gap-2">
        <HeartHandshake className="h-5 w-5 text-accent" aria-hidden />
        Want a demo or to pilot CrisisGrid in your district? <Link href="/contact">Contact us</Link>.
      </p>
    </InfoPage>
  );
}
