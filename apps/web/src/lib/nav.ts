import {
  ClipboardList,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  MapPin,
  MessagesSquare,
  Siren,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from './types';

export interface NavDef {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Empty = every signed-in role. */
  roles: Role[];
  /** One-sentence explanation shown as a tooltip and in the welcome tour. */
  tip: string;
  badge?: 'messages';
}

export const NAV: NavDef[] = [
  {
    href: '/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: [],
    tip: 'Your work at a glance: assigned tasks, to-dos, unread messages and recent team activity.',
  },
  {
    href: '/',
    label: 'Response',
    icon: Siren,
    roles: ['coordinator', 'auditor'],
    tip: 'Run a disaster-response drill: assess districts, approve a plan, track field work, report and warn the public.',
  },
  {
    href: '/field',
    label: 'Missions',
    icon: MapPin,
    roles: ['field_responder'],
    tip: 'Missions approved for your team. Accept one, travel, and check in on site with the code and your GPS.',
  },
  {
    href: '/founder',
    label: 'Founder Studio',
    icon: Lightbulb,
    roles: ['founder'],
    tip: 'Research an underserved district and plan a 6-week heat-resilience pilot with budget and partners.',
  },
  {
    href: '/tasks',
    label: 'Tasks',
    icon: ClipboardList,
    roles: [],
    tip: 'Team tasks. Coordinators and the founder assign them; the assignee updates progress and sends them for review.',
  },
  {
    href: '/todo',
    label: 'To-do',
    icon: ListChecks,
    roles: [],
    tip: 'Your private checklist with deadlines and priorities. Nobody else can see it.',
  },
  {
    href: '/chat',
    label: 'Chat',
    icon: MessagesSquare,
    roles: [],
    tip: 'Message anyone on the team. Messages arrive instantly and stay in your history.',
    badge: 'messages',
  },
  {
    href: '/people',
    label: 'People',
    icon: Users,
    roles: [],
    tip: 'Everyone on CrisisGrid: role, team, contact and who is online now.',
  },
  {
    href: '/email',
    label: 'AI Email',
    icon: Sparkles,
    roles: [],
    tip: 'Describe the email you need. The AI writes a draft you can regenerate, edit, copy and save.',
  },
];

export function navFor(role: Role | undefined): NavDef[] {
  if (!role) return [];
  return NAV.filter((n) => n.roles.length === 0 || n.roles.includes(role));
}
