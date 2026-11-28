import type { HazardType, MissionStatus, ResourceCategory, ResourceStatus, Role, Severity, TaskPriority, TaskStatus } from './types';

export const HAZARD_LABEL: Record<HazardType, string> = {
  heatwave: 'Heatwave',
  flood: 'Flood',
  cyclone: 'Cyclone',
  drought: 'Drought',
  earthquake: 'Earthquake',
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  extreme: 'Extreme',
};

export const CATEGORY_LABEL: Record<ResourceCategory, string> = {
  hospital: 'Hospital',
  cooling_center: 'Cooling centre',
  water_point: 'Water point',
  shelter: 'Relief shelter',
  ambulance: 'Ambulance',
  rescue_team: 'Rescue team',
  water_tanker: 'Water tankers',
  supply_depot: 'Relief supplies',
};

export const RESOURCE_STATUS_LABEL: Record<ResourceStatus, string> = {
  available: 'Available',
  limited: 'Limited',
  unavailable: 'Unavailable',
  unknown: 'Unknown',
};

export const MISSION_STATUS_LABEL: Record<MissionStatus, string> = {
  pending: 'Not started',
  accepted: 'Accepted',
  en_route: 'On the way',
  arrived: 'On site',
  completed: 'Done',
  flagged: 'Needs review',
};

export const ROLE_LABEL: Record<Role, string> = {
  coordinator: 'Coordinator',
  field_responder: 'Field responder',
  founder: 'Founder',
  auditor: 'Auditor',
  member: 'Team member',
};

export const ROLE_HINT: Record<Role, string> = {
  coordinator: 'Runs the response, approves plans and assigns tasks',
  field_responder: 'Checks in at sites on a phone',
  founder: 'Plans a resilience pilot and manages the team',
  auditor: 'Reviews reports and the activity log (read-only)',
  member: 'Works on assigned tasks and chats with the team',
};

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  under_review: 'Under review',
  completed: 'Completed',
};

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

/** "Mon 3 Feb, 14:30" or "Today 14:30". */
export function shortDateTime(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  const sameDay = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `Today ${time}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `Yesterday ${time}`;
  return `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
}

/** Value for <input type="datetime-local"> from an ISO string (local time). */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** ISO string from a datetime-local or date input value (local time), or null when empty. */
export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v.length === 10 ? `${v}T23:59` : v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export const COUNTRY_LABEL = { PK: 'Pakistan', IN: 'India' } as const;

const nf = new Intl.NumberFormat('en-US');
export const num = (n: number | null | undefined) => (n == null ? '—' : nf.format(n));

export function compactPeople(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} million`;
  if (n >= 1_000) return `${Math.round(n / 1000)} thousand`;
  return String(n);
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${num(n)} ${n === 1 ? one : many}`;
}

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'never';
  const mins = Math.round((now - Date.parse(iso)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

export function dueIn(iso: string | null | undefined, now = Date.now()): { text: string; overdue: boolean } {
  if (!iso) return { text: 'No deadline', overdue: false };
  const mins = Math.round((Date.parse(iso) - now) / 60000);
  if (mins < 0) {
    const late = Math.abs(mins);
    return { text: late < 60 ? `${late} min overdue` : `${Math.round(late / 60)} h overdue`, overdue: true };
  }
  return { text: mins < 60 ? `Due in ${mins} min` : `Due in ${Math.round(mins / 60)} h`, overdue: false };
}

export function clockTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function modelLabel(model: string | null | undefined): string {
  if (!model) return 'Rules';
  if (model.startsWith('gemini:')) return `Gemini (${model.slice(7)})`;
  if (model.startsWith('ollama:')) return `Ollama (${model.slice(7)})`;
  if (model.includes('fallback') || model.includes('rejected') || model.includes('deterministic')) return 'Rules (AI not used)';
  if (model.startsWith('google-ortools')) return 'OR-Tools optimiser';
  return 'Rules';
}

export function agentLabel(name: string): string {
  return name
    .split('_')
    .map((w, i) => (i === 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}
