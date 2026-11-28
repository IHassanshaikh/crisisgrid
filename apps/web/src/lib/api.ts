import type {
  AuditEvent,
  DistrictCoverage,
  FounderResult,
  Incident,
  Mission,
  NewIncident,
  Overview,
  Recommendation,
  Resource,
  ResourceStatus,
  Session,
} from './types';
import type {
  AppNotification,
  ChatMessage,
  Conversation,
  DirectoryUser,
  EmailDraft,
  EmailRequest,
  GeneratedEmail,
  NewTask,
  Role,
  Task,
  TaskDetail,
  TaskStatus,
  Todo,
  WorkspaceSummary,
} from './types';
import type { AqiCitiesResponse, AqiDistrictsResponse } from './aqi';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4100';

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setApiToken(next: string | null) {
  token = next;
}
export function getApiToken(): string | null {
  return token;
}

/** Field-level messages from a 400/409 response, e.g. { email: 'Enter a valid email address.' }. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError)) return {};
  const fe = (err.details as { fieldErrors?: Record<string, string[] | undefined> } | undefined)?.fieldErrors ?? {};
  return Object.fromEntries(Object.entries(fe).filter(([, v]) => v?.length).map(([k, v]) => [k, v![0]]));
}
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the CrisisGrid server. Is `pnpm dev:api` running?');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && onUnauthorized && !path.startsWith('/api/auth/login')) onUnauthorized();
    throw new ApiError(res.status, (body as { error?: string }).error ?? `Request failed (${res.status})`, (body as { details?: unknown }).details);
  }
  return body as T;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
const del = <T = { ok: true }>(path: string) => request<T>(path, { method: 'DELETE' });

function qs(params: Record<string, string | undefined | null>): string {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as Array<[string, string]>).toString();
  return s ? `?${s}` : '';
}

export const api = {
  login: (username: string, password: string) => post<Session>('/api/auth/login', { username, password }),
  register: (body: { display_name: string; username: string; email: string; password: string; team?: string }) =>
    post<Session>('/api/auth/register', body),
  logout: () => post<{ ok: true }>('/api/auth/logout'),
  me: () => request<{ user: Session['user']; profile: DirectoryUser; can_manage_tasks: boolean }>('/api/auth/me'),

  // People
  users: (includeInactive = false) => request<DirectoryUser[]>(`/api/users${includeInactive ? '?include_inactive=1' : ''}`),
  updateProfile: (body: Partial<Pick<DirectoryUser, 'display_name' | 'team' | 'email' | 'bio'>>) => patch<DirectoryUser>('/api/users/me', body),
  changePassword: (current_password: string, new_password: string) =>
    post<{ ok: true }>('/api/users/me/password', { current_password, new_password }),
  setRole: (id: string, role: Role) => patch<DirectoryUser>(`/api/users/${id}/role`, { role }),
  setActive: (id: string, active: boolean) => patch<DirectoryUser>(`/api/users/${id}/active`, { active }),

  // Dashboard
  summary: () => request<WorkspaceSummary>('/api/workspace/summary'),
  heartbeat: () =>
    post<{ online: string[]; unread_messages: number; unread_notifications: number }>('/api/workspace/heartbeat'),

  // Tasks
  tasks: (f: { scope?: string; status?: string; priority?: string; q?: string; assignee?: string } = {}) =>
    request<Task[]>(`/api/tasks${qs(f)}`),
  task: (id: string) => request<TaskDetail>(`/api/tasks/${id}`),
  createTask: (body: NewTask) => post<Task>('/api/tasks', body),
  editTask: (id: string, body: Partial<NewTask>) => patch<Task>(`/api/tasks/${id}`, body),
  setTaskStatus: (id: string, body: { status: TaskStatus; progress?: number; note?: string }) => post<Task>(`/api/tasks/${id}/status`, body),
  commentTask: (id: string, note: string) => post<{ ok: true }>(`/api/tasks/${id}/comments`, { note }),
  deleteTask: (id: string) => del(`/api/tasks/${id}`),

  // To-do
  todos: () => request<Todo[]>('/api/todos'),
  createTodo: (body: { title: string; notes?: string; priority?: Todo['priority']; due_at?: string | null }) => post<Todo>('/api/todos', body),
  updateTodo: (id: string, body: Partial<Pick<Todo, 'title' | 'notes' | 'priority' | 'due_at' | 'done'>>) => patch<Todo>(`/api/todos/${id}`, body),
  deleteTodo: (id: string) => del(`/api/todos/${id}`),

  // Chat
  conversations: () => request<Conversation[]>('/api/messages/conversations'),
  unreadMessages: () => request<{ unread: number }>('/api/messages/unread'),
  messagesWith: (userId: string) => request<{ messages: ChatMessage[]; has_more: boolean }>(`/api/messages/with/${userId}`),
  sendMessage: (userId: string, body: string) => post<ChatMessage>(`/api/messages/with/${userId}`, { body }),
  markRead: (userId: string) => post<{ marked: number; unread: number }>(`/api/messages/with/${userId}/read`),

  // Notifications
  notifications: () => request<{ items: AppNotification[]; unread: number }>('/api/notifications'),
  readNotification: (id: string) => post<{ unread: number }>(`/api/notifications/${id}/read`),
  readAllNotifications: () => post<{ unread: number }>('/api/notifications/read-all'),

  // AI email agent
  generateEmail: (body: EmailRequest) => post<GeneratedEmail>('/api/email/generate', body),
  emailDrafts: () => request<EmailDraft[]>('/api/email/drafts'),
  saveEmailDraft: (body: Omit<EmailDraft, 'id' | 'created_at' | 'updated_at'>) => post<EmailDraft>('/api/email/drafts', body),
  updateEmailDraft: (id: string, body: Partial<Pick<EmailDraft, 'recipient' | 'subject' | 'body'>>) =>
    patch<EmailDraft>(`/api/email/drafts/${id}`, body),
  deleteEmailDraft: (id: string) => del(`/api/email/drafts/${id}`),
  demoAccounts: () =>
    request<{ accounts: Array<{ username: string; display_name: string; role: string }>; default_password: string | null }>(
      '/api/auth/demo-accounts',
    ),

  incidents: () => request<Incident[]>('/api/incidents'),
  createIncident: (body: NewIncident) => post<Incident>('/api/incidents', body),
  setIncidentStatus: (id: string, status: 'active' | 'closed') =>
    request<Incident>(`/api/incidents/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  overview: (id: string) => request<Overview>(`/api/incidents/${id}/overview`),
  assess: (id: string) => post(`/api/incidents/${id}/assess`),
  plan: (id: string) => post(`/api/incidents/${id}/plan`),
  sitrep: (id: string) => post(`/api/incidents/${id}/sitrep`),
  draftAdvisory: (id: string) => post(`/api/incidents/${id}/advisory`),

  review: (
    recId: string,
    body: {
      action: 'approve' | 'edit' | 'reject';
      review_notes?: string;
      missions?: Array<{ resource_id: string; deadline_hours?: number }>;
    },
  ) =>
    post<{
      recommendation: Recommendation;
      missions_created: Array<{ id: string; title: string }>;
      missions_skipped: Array<{ resource: string; reason: string }>;
    }>(`/api/recommendations/${recId}/review`, body),

  missions: () => request<Mission[]>('/api/missions'),
  missionStatus: (id: string, status: 'accepted' | 'en_route' | 'arrived') =>
    post<Mission>(`/api/missions/${id}/status`, { status }),
  submitEvidence: (
    id: string,
    body: {
      check_in_code: string;
      gps_lat: number | null;
      gps_lon: number | null;
      gps_source: 'device' | 'manual';
      gps_accuracy_m?: number | null;
      notes: string;
    },
  ) => post<{ mission: Mission; verification: { flags: string[]; flag_labels: string[]; next_status: string } }>(
    `/api/missions/${id}/evidence`,
    body,
  ),
  reviewMission: (id: string, action: 'confirm' | 'reopen', notes: string) =>
    post<Mission>(`/api/missions/${id}/review`, { action, notes }),

  resources: (country?: string) => request<Resource[]>(`/api/resources${country ? `?country=${country}` : ''}`),
  verifyResource: (id: string, status: ResourceStatus, capacity_available?: number | null) =>
    post<Resource>(`/api/resources/${id}/verify`, { status, capacity_available }),
  districts: (country: string, hazard: string) =>
    request<{ hazard: string; districts: DistrictCoverage[] }>(`/api/resources/districts?country=${country}&hazard=${hazard}`),

  audit: (incidentId?: string) => request<AuditEvent[]>(`/api/audit?limit=100${incidentId ? `&incidentId=${incidentId}` : ''}`),

  aqiCities: () => request<AqiCitiesResponse>('/api/aqi/cities'),
  aqiDistricts: (country?: 'PK' | 'IN') =>
    request<AqiDistrictsResponse>(`/api/aqi/districts${country ? `?country=${country}` : ''}`),

  founderLatest: () => request<FounderResult>('/api/founder/latest'),
  founderRun: (country_code: 'PK' | 'IN', target_district?: string) =>
    post<FounderResult>('/api/founder/run', { country_code, target_district }),
};
