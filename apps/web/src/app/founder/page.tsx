'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useRequireRole } from '@/lib/auth';
import { clockTime, modelLabel, num } from '@/lib/format';
import type { CountryCode, DistrictCoverage, FounderResult } from '@/lib/types';
import { AgentInspector } from '@/components/AgentInspector';
import { CommandHeader } from '@/components/CommandHeader';
import { Button, Card, Field, Notice, Spinner, Stat, Status, inputClass } from '@/components/ui';

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Card className="p-4" aria-labelledby={`f-${n}`}>
      <h2 id={`f-${n}`} className="text-base font-semibold text-ink">
        <span className="text-ink-3">{n}.</span> {title}
      </h2>
      <div className="mt-2 space-y-2 text-sm text-ink-2">{children}</div>
    </Card>
  );
}

export default function FounderPage() {
  const user = useRequireRole(['founder']);
  const [country, setCountry] = useState<CountryCode>('PK');
  const [districts, setDistricts] = useState<DistrictCoverage[]>([]);
  const [district, setDistrict] = useState('');
  const [data, setData] = useState<FounderResult | null>(null);
  const [busy, setBusy] = useState<null | 'run' | 'approve' | 'reject'>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!user) return;
    api.founderLatest().then(setData).catch(() => setData(null));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    api
      .districts(country, 'heatwave')
      .then((r) => {
        setDistricts(r.districts);
        setDistrict(r.districts[0]?.name ?? '');
      })
      .catch(() => setDistricts([]));
  }, [user, country]);

  async function runResearch(e: React.FormEvent) {
    e.preventDefault();
    setBusy('run');
    setError(null);
    try {
      setData(await api.founderRun(country, district || undefined));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Research failed.');
    } finally {
      setBusy(null);
    }
  }

  async function decide(action: 'approve' | 'reject') {
    if (!data?.recommendation) return;
    setBusy(action);
    setError(null);
    try {
      await api.review(data.recommendation.id, action === 'reject' ? { action, review_notes: reason.trim() } : { action });
      setData(await api.founderLatest());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save.');
    } finally {
      setBusy(null);
    }
  }

  if (!user) {
    return (
      <main id="main" className="p-8">
        <Spinner />
      </main>
    );
  }

  const rec = data?.recommendation;
  const p = rec?.payload;

  return (
    <>
      <CommandHeader />
      <main id="main" className="mx-auto max-w-5xl space-y-4 p-4">
        <div>
          <h1 className="text-xl font-semibold text-ink">Founder Studio</h1>
          <p className="text-ink-2">Find an underserved district and plan a 6-week heat resilience pilot, using the same data as the response team.</p>
        </div>

        <form onSubmit={runResearch} className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-4">
          <Field label="Country">
            {(fp) => (
              <select {...fp} className={inputClass} value={country} onChange={(e) => setCountry(e.target.value as CountryCode)}>
                <option value="PK">Pakistan</option>
                <option value="IN">India</option>
              </select>
            )}
          </Field>
          <Field label="District">
            {(fp) => (
              <select {...fp} className={inputClass} value={district} onChange={(e) => setDistrict(e.target.value)}>
                {districts.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}, {d.admin_level_1}
                    {d.has_gap ? ' — no cooling cover' : ''}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Button type="submit" variant="primary" busy={busy === 'run'}>
            {busy === 'run' ? 'Running 6 agents…' : 'Run research'}
          </Button>
        </form>

        {error && <Notice tone="danger">{error}</Notice>}
        {!p && !busy && <Notice tone="info">Choose a district and run the research. You will get a target profile, partners, budget, pilot plan and a draft email to approve.</Notice>}

        {p && rec && (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              <Section n={1} title={`Target: ${p.market.district}, ${p.market.admin_level_1}`}>
                <dl className="grid grid-cols-2 gap-3">
                  <Stat label="Population" value={num(p.market.population)} />
                  <Stat label="Cooling cover" value={p.market.has_cooling_gap ? 'None verified' : 'Some'} tone={p.market.has_cooling_gap ? 'danger' : 'ok'} />
                </dl>
                <p className="text-xs text-ink-3">Population: {p.market.population_source}. Vulnerability index is demo data.</p>
                {p.market.other_gap_districts.length > 0 && <p>Other districts without cover: {p.market.other_gap_districts.join(', ')}.</p>}
              </Section>

              <Section n={2} title="Possible partners">
                <ul className="space-y-1.5">
                  {p.partners.map((x) => (
                    <li key={x.name}>
                      <span className="font-medium text-ink">{x.name}</span> — {x.type} ({x.coverage}){' '}
                      <Status tone="warn">Verify first</Status>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-ink-3">A fixed shortlist, not a live search. Staff, capacity and contacts are unknown until you verify them.</p>
              </Section>

              <Section n={3} title="Budget estimate">
                <p className="text-lg font-semibold text-ink">
                  {p.feasibility.currency} {num(p.feasibility.estimated_total)} <span className="text-sm font-normal text-ink-3">for {p.feasibility.duration_weeks} weeks</span>
                </p>
                <ul className="list-disc pl-5">
                  {p.feasibility.breakdown.map((b) => (
                    <li key={b.item}>{b.item}: {p.feasibility.currency} {num(b.monthly)}/month</li>
                  ))}
                </ul>
                <p className="text-xs text-ink-3">{p.feasibility.assumptions.join(' ')}</p>
              </Section>

              <Section n={4} title={p.pilot_plan.name}>
                <ol className="space-y-1">
                  {p.pilot_plan.phases.map((ph) => (
                    <li key={ph.weeks}>
                      <span className="font-medium text-ink">Weeks {ph.weeks}:</span> {ph.goal}
                    </li>
                  ))}
                </ol>
                <p className="font-medium text-ink">Success looks like</p>
                <ul className="list-disc pl-5">
                  {p.pilot_plan.success_measures.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </Section>
            </div>

            <Section n={5} title="Draft email — needs your approval">
              {rec.status === 'approved' && <Notice tone="ok">Approved {clockTime(rec.reviewed_at)}. CrisisGrid does not send email; copy it into your mail app.</Notice>}
              {rec.status === 'rejected' && <Notice tone="warn">Rejected — “{rec.review_notes}”.</Notice>}
              {rec.status === 'superseded' && <Notice tone="neutral">Replaced by a newer run.</Notice>}
              <div className="rounded-md border border-line bg-canvas p-3">
                <p className="text-ink"><span className="text-ink-3">To:</span> {p.outreach_draft.recipient}</p>
                <p className="text-ink"><span className="text-ink-3">Subject:</span> {p.outreach_draft.subject}</p>
                <p className="mt-2 whitespace-pre-wrap text-ink">{p.outreach_draft.body}</p>
              </div>
              <p className="text-xs text-ink-3">
                {p.outreach_draft.written_by === 'ai' ? 'Written by AI and checked for unsupported claims.' : 'Written from a template (AI not used).'}
              </p>
              <Link
                href={`/email?${new URLSearchParams({
                  recipient: p.outreach_draft.recipient,
                  subject: p.outreach_draft.subject,
                  purpose: `Ask ${p.outreach_draft.recipient} for a short call about partnering on ${p.pilot_plan.name}`,
                  context: `${p.market.district} (${p.market.admin_level_1}) has ${num(p.market.population)} people (${p.market.population_source}) and ${
                    p.market.has_cooling_gap ? 'no verified cooling cover' : 'limited cooling cover'
                  }. Plan: ${p.feasibility.duration_weeks}-week pilot with ${p.pilot_plan.phases.length} phases. Partner capacity is not yet confirmed.`,
                }).toString()}`}
                className="inline-flex w-fit items-center gap-2 rounded-md border border-line-strong px-3 py-1.5 text-sm font-medium text-ink transition hover:bg-neutral-soft"
              >
                <Sparkles className="h-4 w-4 text-accent" aria-hidden /> Write your own version with the AI Email Agent
              </Link>
              {rec.status === 'pending' && (
                <div className="flex flex-wrap items-end gap-2">
                  <Button variant="primary" busy={busy === 'approve'} onClick={() => decide('approve')}>Approve draft</Button>
                  <Field label="Reason (to reject)">
                    {(fp) => <input {...fp} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />}
                  </Field>
                  <Button variant="danger" busy={busy === 'reject'} disabled={reason.trim().length < 3} onClick={() => decide('reject')}>
                    Reject
                  </Button>
                </div>
              )}
            </Section>

            <Card className="p-4" aria-labelledby="disclosure-heading">
              <h2 id="disclosure-heading" className="text-base font-semibold text-ink">Disclosure</h2>
              <dl className="mt-2 grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Stat label="Agent steps" value={p.disclosure.agent_steps} />
                <Stat label="AI calls" value={p.disclosure.ai_calls} />
                <Stat label="Tokens in / out" value={`${num(p.disclosure.tokens_in)} / ${num(p.disclosure.tokens_out)}`} />
                <Stat label="Estimated time saved" value={`${Math.round(p.time_saved.estimated_minutes_saved / 60)} h`} />
              </dl>
              <p className="mt-2 text-sm text-ink-2">
                Used: {Array.from(new Set(p.disclosure.models_used.map(modelLabel))).join(', ')}. {p.disclosure.cost}
              </p>
              <p className="text-xs text-ink-3">
                {p.time_saved.note} Manual estimate {Math.round(p.time_saved.manual_estimate_minutes / 60)} h; tool runtime{' '}
                {p.time_saved.tool_runtime_minutes} min; review {p.time_saved.human_review_minutes} min.
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm text-ink-2">
                {p.responsible_ai.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <div className="mt-3">
                <AgentInspector runs={data?.agent_runs ?? []} />
              </div>
            </Card>
          </>
        )}
      </main>
    </>
  );
}
