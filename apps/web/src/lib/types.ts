export type CountryCode = 'PK' | 'IN';
export type Role = 'coordinator' | 'field_responder' | 'founder' | 'auditor' | 'member';
export type HazardType = 'heatwave' | 'flood' | 'cyclone' | 'drought' | 'earthquake';
export type Severity = 'low' | 'medium' | 'high' | 'extreme';
export type ResourceCategory =
  | 'hospital'
  | 'cooling_center'
  | 'water_point'
  | 'shelter'
  | 'ambulance'
  | 'rescue_team'
  | 'water_tanker'
  | 'supply_depot';
export type ResourceStatus = 'available' | 'limited' | 'unavailable' | 'unknown';
export type MissionStatus = 'pending' | 'accepted' | 'en_route' | 'arrived' | 'completed' | 'flagged';
export type RecStatus = 'pending' | 'approved' | 'edited' | 'rejected' | 'superseded';

export interface User {
  id: string;
  username: string;
  display_name: string;
  role: Role;
  team: string | null;
}

export interface Session {
  token: string;
  expires_at: string;
  user: User;
}

export interface Incident {
  id: string;
  country_code: CountryCode;
  admin_level_1: string;
  title: string;
  hazard_type: HazardType;
  severity: Severity;
  is_simulated: number;
  status: 'active' | 'closed';
  source: string | null;
  lat: number;
  lon: number;
  impact_radius_km: number;
  created_at: string;
  open_missions?: number;
  flagged_missions?: number;
  pending_reviews?: number;
}

export interface NewIncident {
  country_code: CountryCode;
  admin_level_1: string;
  title: string;
  hazard_type: HazardType;
  severity: Severity;
  lat: number;
  lon: number;
  impact_radius_km?: number;
  source?: string;
}

export interface Resource {
  id: string;
  country_code: CountryCode;
  district_id: string | null;
  district_name: string | null;
  name: string;
  category: ResourceCategory;
  category_label: string;
  mobility: 'fixed' | 'mobile';
  operator: string | null;
  status: ResourceStatus;
  capacity_total: number | null;
  capacity_available: number | null;
  capacity_unit: string | null;
  lat: number;
  lon: number;
  last_verified_at: string | null;
  age_hours: number | null;
  is_stale: boolean;
  is_usable: boolean;
}

export interface DistrictCoverage {
  id: string;
  country_code: CountryCode;
  admin_level_1: string;
  name: string;
  authority_body: string;
  population: number;
  population_source: string;
  vulnerability_index: number;
  centroid_lat: number;
  centroid_lon: number;
  covering_count: number;
  has_gap: boolean;
  nearest_cover_km: number | null;
}

export interface AgentRun {
  id: string;
  run_group_id: string;
  agent_name: string;
  model_name: string | null;
  inputs_json: string;
  outputs_json: string;
  assumptions: string | null;
  uncertainty: 'low' | 'medium' | 'high' | null;
  tokens_in: number;
  tokens_out: number;
  duration_ms: number;
  created_at: string;
}

export interface AssessedDistrict {
  id: string;
  name: string;
  admin_level_1: string;
  authority_body: string;
  population: number;
  population_source: string;
  vulnerability_index: number;
  distance_from_incident_km: number;
  has_gap: boolean;
  covering_count: number;
  priority_score: number;
}

export interface Assessment {
  created_at: string;
  hazard: string;
  summary: string;
  summary_written_by: 'ai' | 'rules';
  summary_caveat?: string | null;
  recommended_actions: string[];
  districts_affected: number;
  districts_with_gap: number;
  population_affected: number;
  population_in_gaps: number;
  coverage_rule: string;
  districts: AssessedDistrict[];
  resources_usable: number;
  resources_in_reach: number;
  by_category: Array<{ category: ResourceCategory; label: string; usable: number; needs_check: number }>;
  missing_categories: string[];
  needs_check: Array<{ id: string; name: string; category: ResourceCategory; status: string; age_hours: number | null; reason: string }>;
  weather_now?: { status: string; temperature_c?: number; feels_like_c?: number; humidity_pct?: number; wind_kmh?: number };
}

export interface ProposedMission {
  resource_id: string;
  resource_name: string;
  category: ResourceCategory;
  action_type: 'activate' | 'dispatch';
  district_id: string;
  district_name: string;
  title: string;
  assigned_team: string;
  distance_km: number;
  deadline_hours: number;
  priority: 'urgent' | 'normal';
}

export interface PlanPayload {
  summary: string;
  missions: ProposedMission[];
  excluded: Array<{ id: string; name: string; category: string; reason: string; reason_label: string }>;
  still_uncovered: string[];
  handoffs: Array<{ department: string; task: string }>;
  edited_from?: number;
}

export interface Recommendation<P = Record<string, unknown>> {
  id: string;
  incident_id: string | null;
  type: 'allocation' | 'advisory' | 'founder_outreach';
  status: RecStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
  payload: P;
}

export interface Mission {
  id: string;
  incident_id: string;
  incident_title: string;
  hazard_type: HazardType;
  resource_id: string | null;
  resource_name: string | null;
  resource_category: ResourceCategory | null;
  district_name: string | null;
  action_type: 'activate' | 'dispatch';
  title: string;
  assigned_team: string | null;
  target_lat: number | null;
  target_lon: number | null;
  distance_km: number | null;
  status: MissionStatus;
  check_in_code?: string;
  deadline: string | null;
  completed_at: string | null;
  created_at: string;
  last_issues: string[];
  last_notes: string | null;
}

export interface SitRep {
  created_at: string;
  title: string;
  summary: string;
  summary_written_by: 'ai' | 'rules';
  summary_caveat?: string | null;
  verified_completions: Array<{ id: string; title: string; district: string | null; verified_by: string }>;
  flagged: Array<{ id: string; title: string; district: string | null; issues: string[] }>;
  in_progress: Array<{ id: string; title: string; district: string | null; status: MissionStatus }>;
  unresolved_needs: Array<{ district: string; population: number; reason: string }>;
  data_quality_caveats: string[];
  metrics: {
    total_missions: number;
    completed: number;
    flagged: number;
    in_progress: number;
    not_started: number;
    unresolved_districts: number;
    stale_resources: number;
    median_response_minutes: number | null;
  };
}

export interface AdvisoryPayload {
  hazard: HazardType;
  area: string;
  places: string[];
  drafts: Array<{ lang: string; language: string; dir: 'ltr' | 'rtl'; text: string; source: 'template' | 'ai_translation' }>;
  notes: string[];
  review_note: string;
}

export interface Overview {
  incident: Incident;
  rules: { hazard: { label: string; coverage: { label: string; radius_km: number } }; staleness_hours: number };
  assessment: Assessment | null;
  assessment_runs: AgentRun[];
  plan: Recommendation<PlanPayload> | null;
  plan_runs: AgentRun[];
  missions: Mission[];
  sitrep: SitRep | null;
  sitrep_runs: AgentRun[];
  advisory: Recommendation<AdvisoryPayload> | null;
  advisory_runs: AgentRun[];
}

export interface AuditEvent {
  id: string;
  actor_role: string | null;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  payload_json: string;
  created_at: string;
}

export interface FounderPayload {
  country_code: CountryCode;
  district: string;
  market: {
    district: string;
    admin_level_1: string;
    population: number;
    population_source: string;
    vulnerability_index: number;
    has_cooling_gap: boolean;
    other_gap_districts: string[];
  };
  partners: Array<{ name: string; type: string; coverage: string; status: string; unknown: string[]; possible_role: string }>;
  feasibility: {
    currency: string;
    estimated_total: number;
    duration_weeks: number;
    breakdown: Array<{ item: string; monthly: number }>;
    assumptions: string[];
  };
  pilot_plan: { name: string; phases: Array<{ weeks: string; goal: string }>; success_measures: string[]; risks: string[] };
  outreach_draft: { subject: string; body: string; recipient: string; written_by: 'ai' | 'rules'; caveat?: string };
  disclosure: { models_used: string[]; agent_steps: number; ai_calls: number; tokens_in: number; tokens_out: number; runtime_ms: number; cost: string };
  time_saved: { manual_estimate_minutes: number; tool_runtime_minutes: number; human_review_minutes: number; estimated_minutes_saved: number; note: string };
  responsible_ai: string[];
}

export interface FounderResult {
  recommendation: Recommendation<FounderPayload> | null;
  agent_runs: AgentRun[];
}

// ---- Collaboration -------------------------------------------------------

export interface DirectoryUser {
  id: string;
  username: string;
  display_name: string;
  role: Role;
  team: string | null;
  email: string | null;
  bio: string | null;
  is_active: boolean;
  last_seen_at: string | null;
  created_at: string;
  online: boolean;
}

export type TaskStatus = 'pending' | 'in_progress' | 'under_review' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface Task {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  progress: number;
  deadline: string | null;
  created_by: string;
  assigned_to: string;
  assignee_name: string;
  assignee_role: Role;
  creator_name: string;
  comment_count: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface TaskUpdate {
  id: string;
  task_id: string;
  user_id: string;
  user_name: string;
  kind: 'created' | 'status' | 'comment' | 'edited' | 'reassigned';
  from_status: TaskStatus | null;
  to_status: TaskStatus | null;
  progress: number | null;
  note: string | null;
  created_at: string;
}

export interface TaskDetail extends Task {
  updates: TaskUpdate[];
  permissions: { edit: boolean; update_progress: boolean; complete: boolean; comment: boolean };
}

export interface NewTask {
  title: string;
  description: string;
  priority: TaskPriority;
  deadline: string | null;
  assigned_to: string;
}

export interface Todo {
  id: string;
  title: string;
  notes: string;
  priority: 'low' | 'medium' | 'high';
  due_at: string | null;
  done: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

export interface Conversation {
  id: string;
  username: string;
  display_name: string;
  role: Role;
  team: string | null;
  last_seen_at: string | null;
  last_body: string | null;
  last_sender_id: string | null;
  last_at: string | null;
  unread: number;
  online: boolean;
}

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  created_at: string;
  read_at: string | null;
}

export type EmailTone = 'formal' | 'friendly' | 'urgent' | 'persuasive' | 'apologetic';

export interface EmailRequest {
  recipient: string;
  subject: string;
  purpose: string;
  context: string;
  tone: EmailTone;
  length: 'short' | 'medium' | 'long';
  instructions: string;
  previous_body?: string;
}

export interface GeneratedEmail {
  subject: string;
  body: string;
  provider: string;
  model_name: string;
  tokens_in: number;
  tokens_out: number;
  duration_ms: number;
  generated_at: string;
}

export interface EmailDraft {
  id: string;
  recipient: string;
  subject: string;
  body: string;
  purpose: string;
  context: string;
  tone: string;
  instructions: string;
  model_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceSummary {
  tasks: {
    assigned_open: number;
    in_progress: number;
    overdue: number;
    due_soon: number;
    completed_week: number;
    awaiting_my_review: number;
    team_open: number | null;
    team_overdue: number | null;
  };
  todos: { open: number; done: number; overdue: number };
  my_tasks: Array<Pick<Task, 'id' | 'title' | 'priority' | 'status' | 'progress' | 'deadline' | 'creator_name'>>;
  my_todos: Array<Pick<Todo, 'id' | 'title' | 'priority' | 'due_at' | 'done'>>;
  activity: Array<{
    id: string;
    kind: TaskUpdate['kind'];
    from_status: TaskStatus | null;
    to_status: TaskStatus | null;
    progress: number | null;
    note: string | null;
    created_at: string;
    user_name: string;
    task_id: string;
    task_title: string;
  }>;
  unread_messages: number;
  unread_notifications: number;
  team_size: number;
  can_manage_tasks: boolean;
}
