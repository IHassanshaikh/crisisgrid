'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useAuth, useRequireRole } from '@/lib/auth';
import { COUNTRY_LABEL, HAZARD_LABEL, SEVERITY_LABEL, plural } from '@/lib/format';
import type { AuditEvent, DistrictCoverage, Incident, NewIncident, Overview, Resource, ResourceStatus } from '@/lib/types';
import { AdvisoryPanel, SitRepPanel } from '@/components/SitRepPanel';
import { ApprovalGatePanel } from '@/components/ApprovalGatePanel';
import { AssessmentPanel } from '@/components/AssessmentPanel';
import { AuditDrawer } from '@/components/AuditDrawer';
import { CommandHeader } from '@/components/CommandHeader';
import { CrisisMap } from '@/components/CrisisMap';
import { FieldWorkPanel } from '@/components/FieldWorkPanel';
import { IncidentPanel } from '@/components/IncidentPanel';
import { ResourceRegistry } from '@/components/ResourceRegistry';
import { StepSection, WorkflowBar, computeSteps } from '@/components/WorkflowBar';
import { Button, Notice, Spinner, cx } from '@/components/ui';
import { AqiHighlight } from '@/components/AqiHighlight';
import { AqiPanel } from '@/components/AqiPanel';
import { distanceKm, useDistrictAqi } from '@/lib/aqi';

type Tab = 'response' | 'resources' | 'activity';
type Busy = null | 'assess' | 'plan' | 'sitrep' | 'advisory' | 'close';
const INTRO_KEY = 'cg_intro_dismissed';

export default function CommandCenterPage() {
  const user = useRequireRole(['coordinator', 'auditor']);
  const { ready } = useAuth();
  const canAct = user?.role === 'coordinator';

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [districts, setDistricts] = useState<DistrictCoverage[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [tab, setTab] = useState<Tab>('response');
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'danger' | 'warn'; text: string } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [showAqi, setShowAqi] = useState(true);

  useEffect(() => {
    try {
      setShowIntro(window.localStorage.getItem(INTRO_KEY) !== '1');
    } catch {
      setShowIntro(true);
    }
  }, []);

  const loadIncidents = useCallback(async () => {
    try {
      const list = await api.incidents();
      setIncidents(list);
      setLoadError(null);
      setSelectedId((cur) => cur ?? list.find((i) => i.status === 'active')?.id ?? list[0]?.id ?? null);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Could not load incidents.');
    }
  }, []);

  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedId;

  const loadOverview = useCallback(async (id: string) => {
    try {
      const next = await api.overview(id);
      // A slow reply for another incident must not replace the one on screen.
      if (selectedRef.current !== id) return;
      setOverview(next);
      setLoadError(null);
    } catch (err) {
      if (selectedRef.current === id) setLoadError(err instanceof ApiError ? err.message : 'Could not load this incident.');
    }
  }, []);

  useEffect(() => {
    if (user) loadIncidents();
  }, [user, loadIncidents]);

  const incident = overview?.incident ?? incidents.find((i) => i.id === selectedId) ?? null;
  const country = incident?.country_code;
  const hazard = incident?.hazard_type;

  useEffect(() => {
    if (!selectedId || !user) return;
    setOverview(null);
    loadOverview(selectedId);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadOverview(selectedId);
    }, 20000);
    return () => clearInterval(timer);
  }, [selectedId, user, loadOverview]);

  const loadMapData = useCallback(async () => {
    if (!country || !hazard) return;
    const [d, r] = await Promise.all([api.districts(country, hazard), api.resources(country)]);
    setDistricts(d.districts);
    setResources(r);
  }, [country, hazard]);

  useEffect(() => {
    loadMapData().catch(() => undefined);
  }, [loadMapData]);

  useEffect(() => {
    if (tab === 'activity' && selectedId) api.audit(selectedId).then(setEvents).catch(() => setEvents([]));
  }, [tab, selectedId, overview]);

  const steps = useMemo(() => computeSteps(overview), [overview]);
  const affectedIds = useMemo(() => new Set(overview?.assessment?.districts.map((d) => d.id) ?? []), [overview]);
  const mapDistricts = useMemo(
    () => (affectedIds.size ? districts.filter((d) => affectedIds.has(d.id)) : districts),
    [districts, affectedIds],
  );
  const districtAqi = useDistrictAqi(country);
  const areaAqi = useMemo(() => {
    if (!incident) return [];
    // After an assessment: the affected districts. Before: districts inside the impact area.
    const inArea = (d: { id: string; centroid_lat: number; centroid_lon: number }) =>
      affectedIds.size
        ? affectedIds.has(d.id)
        : distanceKm(incident.lat, incident.lon, d.centroid_lat, d.centroid_lon) <= incident.impact_radius_km;
    return (districtAqi.data?.districts ?? []).filter(inArea);
  }, [districtAqi.data, affectedIds, incident]);

  async function refresh() {
    if (selectedId) await Promise.all([loadOverview(selectedId), loadIncidents(), loadMapData()]);
  }

  async function run(kind: Exclude<Busy, null>, fn: () => Promise<unknown>, success: string) {
    setBusy(kind);
    setMessage(null);
    try {
      await fn();
      await refresh();
      setMessage({ tone: 'ok', text: success });
    } catch (err) {
      setMessage({ tone: 'danger', text: err instanceof ApiError ? err.message : 'Something went wrong.' });
    } finally {
      setBusy(null);
    }
  }

  async function decide(recId: string, decision: Parameters<typeof api.review>[1]) {
    const r = await api.review(recId, decision);
    await refresh();
    const created = r.missions_created.length;
    if (decision.action === 'reject') setMessage({ tone: 'ok', text: 'Rejected. Nothing was sent.' });
    else if (r.recommendation.type === 'advisory') setMessage({ tone: 'ok', text: 'Advisory approved and released (drill).' });
    else setMessage({ tone: 'ok', text: `${plural(created, 'action')} sent to field teams.` });
    return { created, skipped: r.missions_skipped };
  }

  async function verifyResource(id: string, status: ResourceStatus, capacity: number | null) {
    await api.verifyResource(id, status, capacity);
    await loadMapData();
    setMessage({ tone: 'ok', text: 'Resource status saved. Run the assessment again to update the picture.' });
  }

  async function createIncident(payload: NewIncident) {
    const inc = await api.createIncident(payload);
    await loadIncidents();
    setSelectedId(inc.id);
    setTab('response');
    setMessage({ tone: 'ok', text: `Drill “${inc.title}” created. Start with step 1.` });
  }

  if (!ready || !user) {
    return (
      <main id="main" className="p-8">
        <Spinner />
      </main>
    );
  }

  const active = incident?.status === 'active';
  const act = canAct && active;
  const [sAssess, sPlan, sField, sReport, sAdvisory] = steps;

  return (
    <>
      <CommandHeader />
      <main id="main" className="mx-auto grid max-w-[1440px] gap-4 p-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside aria-label="Incident list" className="space-y-3">
          <IncidentPanel incidents={incidents} selectedId={selectedId} canCreate={canAct} onSelect={setSelectedId} onCreate={createIncident} />
          {!canAct && <Notice tone="info">You have read-only access. You can generate situation reports.</Notice>}
        </aside>

        <div className="min-w-0 space-y-4">
          {loadError && (
            <Notice tone="danger" title="Cannot load data" action={<Button size="sm" onClick={loadIncidents}>Retry</Button>}>
              {loadError}
            </Notice>
          )}

          <AqiHighlight />

          {showIntro && (
            <Notice
              tone="info"
              title="How a response works"
              action={
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setShowIntro(false);
                    try {
                      window.localStorage.setItem(INTRO_KEY, '1');
                    } catch {
                      /* ignore */
                    }
                  }}
                >
                  Got it
                </Button>
              }
            >
              Work through the five steps for an incident. Agents do the analysis; nothing reaches field teams or the public until a
              coordinator approves it.
            </Notice>
          )}

          {incident && (
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-xl font-semibold text-ink">{incident.title}</h1>
                <p className="text-sm text-ink-2">
                  {HAZARD_LABEL[incident.hazard_type]} · {SEVERITY_LABEL[incident.severity]} severity · {incident.admin_level_1},{' '}
                  {COUNTRY_LABEL[incident.country_code]} · impact area {incident.impact_radius_km} km
                  {incident.status === 'closed' && ' · Closed'}
                </p>
                {incident.source && <p className="text-xs text-ink-3">{incident.source}</p>}
              </div>
              {canAct && (
                <Button
                  size="sm"
                  busy={busy === 'close'}
                  onClick={() =>
                    run(
                      'close',
                      () => api.setIncidentStatus(incident.id, active ? 'closed' : 'active'),
                      active ? 'Incident closed.' : 'Incident reopened.',
                    )
                  }
                >
                  {active ? 'Close incident' : 'Reopen incident'}
                </Button>
              )}
            </div>
          )}

          <div role="status" aria-live="polite">
            {message && <Notice tone={message.tone}>{message.text}</Notice>}
          </div>

          <div role="tablist" aria-label="Views" className="flex gap-1 border-b border-line">
            {(
              [
                ['response', 'Response'],
                ['resources', 'Resources'],
                ['activity', 'Activity'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                aria-controls={`panel-${id}`}
                id={`tab-${id}`}
                onClick={() => setTab(id)}
                className={cx(
                  '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
                  tab === id ? 'border-accent text-accent' : 'border-transparent text-ink-2 hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {!overview && selectedId && !loadError && <Spinner label="Loading incident" />}

          {tab === 'response' && overview && (
            <div id="panel-response" role="tabpanel" aria-labelledby="tab-response" className="space-y-4">
              <WorkflowBar steps={steps} />
              <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
                <div className="min-w-0 space-y-4">
                  <StepSection
                    step={sAssess}
                    action={
                      act && (
                        <Button
                          variant={overview.assessment ? 'secondary' : 'primary'}
                          busy={busy === 'assess'}
                          onClick={() => run('assess', () => api.assess(incident!.id), 'Assessment complete.')}
                        >
                          {overview.assessment ? 'Run again' : 'Run assessment'}
                        </Button>
                      )
                    }
                  >
                    <AssessmentPanel overview={overview} resources={resources} canAct={!!act} onVerify={verifyResource} />
                  </StepSection>

                  <StepSection
                    step={sPlan}
                    action={
                      act && overview.plan?.status !== 'pending' && (
                        <Button
                          variant={!overview.plan && overview.assessment ? 'primary' : 'secondary'}
                          busy={busy === 'plan'}
                          onClick={() => run('plan', () => api.plan(incident!.id), 'Plan ready. Review it below.')}
                        >
                          {overview.plan ? 'Propose a new plan' : 'Propose plan'}
                        </Button>
                      )
                    }
                  >
                    <ApprovalGatePanel plan={overview.plan} runs={overview.plan_runs} canAct={!!act} onDecide={decide} />
                  </StepSection>

                  <StepSection step={sField}>
                    <FieldWorkPanel
                      missions={overview.missions}
                      canAct={!!act}
                      onReview={async (id, action, notes) => {
                        await api.reviewMission(id, action, notes);
                        await refresh();
                        setMessage({ tone: 'ok', text: action === 'confirm' ? 'Marked as done.' : 'Sent back to the field team.' });
                      }}
                    />
                  </StepSection>

                  <StepSection
                    step={sReport}
                    action={
                      <Button
                        variant={overview.sitrep ? 'secondary' : overview.missions.length ? 'primary' : 'secondary'}
                        busy={busy === 'sitrep'}
                        onClick={() => run('sitrep', () => api.sitrep(incident!.id), 'Situation report ready.')}
                      >
                        {overview.sitrep ? 'Update report' : 'Generate report'}
                      </Button>
                    }
                  >
                    <SitRepPanel sitrep={overview.sitrep} runs={overview.sitrep_runs} />
                  </StepSection>

                  <StepSection
                    step={sAdvisory}
                    action={
                      act && overview.advisory?.status !== 'pending' && (
                        <Button
                          busy={busy === 'advisory'}
                          onClick={() => run('advisory', () => api.draftAdvisory(incident!.id), 'Advisory drafted. Check it before release.')}
                        >
                          {overview.advisory ? 'Draft again' : 'Draft advisory'}
                        </Button>
                      )
                    }
                  >
                    <AdvisoryPanel advisory={overview.advisory} runs={overview.advisory_runs} canAct={!!act} onDecide={decide} />
                  </StepSection>
                </div>
                <div className="space-y-3 xl:sticky xl:top-4 xl:self-start">
                  <label className="flex w-fit items-center gap-2 text-sm text-ink-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--color-accent)]"
                      checked={showAqi}
                      onChange={(e) => setShowAqi(e.target.checked)}
                    />
                    Show live air quality on the map
                  </label>
                  <CrisisMap
                    incident={incident}
                    districts={mapDistricts}
                    resources={resources}
                    coverageLabel={overview.rules.hazard.coverage.label}
                    aqi={areaAqi}
                    showAqi={showAqi}
                  />
                  {districtAqi.data?.configured !== false && <AqiPanel districts={areaAqi} error={districtAqi.error} />}
                </div>
              </div>
            </div>
          )}

          {tab === 'resources' && (
            <div id="panel-resources" role="tabpanel" aria-labelledby="tab-resources">
              <ResourceRegistry resources={resources} canVerify={!!canAct} onVerify={verifyResource} />
            </div>
          )}

          {tab === 'activity' && (
            <div id="panel-activity" role="tabpanel" aria-labelledby="tab-activity">
              <AuditDrawer events={events} />
            </div>
          )}
        </div>
      </main>
    </>
  );
}
