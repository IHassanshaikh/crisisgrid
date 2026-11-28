import React from 'react';
import Link from 'next/link';
import { ClipboardList, MessagesSquare, ShieldCheck, Sparkles } from 'lucide-react';
import { Logo } from './Logo';

const POINTS = [
  { icon: ShieldCheck, title: 'Human-approved response', text: 'Agents assess and plan; nothing reaches field teams or the public until a coordinator approves it.' },
  { icon: ClipboardList, title: 'Tasks and to-dos', text: 'Assign work to real teammates, track progress and review it before it is closed.' },
  { icon: MessagesSquare, title: 'Live team chat', text: 'Message anyone on the team; updates arrive instantly.' },
  { icon: Sparkles, title: 'AI email drafting', text: 'Describe the email; edit, copy and save the AI draft.' },
];

/** Two-column layout for sign-in and sign-up: brand story on the left, the form on the right. */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-[calc(100vh-1px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section
        aria-label="About CrisisGrid"
        className="relative hidden overflow-hidden bg-[linear-gradient(150deg,#0f1f3d_0%,#123f86_55%,#1d5bb8_100%)] px-10 py-12 text-white lg:flex lg:flex-col"
      >
        <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]">
          <defs>
            <pattern id="auth-grid" width="36" height="36" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.6" fill="#fff" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#auth-grid)" />
        </svg>
        <div className="relative">
          <Link href="/login" className="inline-block rounded-md">
            <Logo size={36} inverted />
          </Link>
        </div>
        <div className="relative mt-auto max-w-lg">
          <h2 className="text-3xl font-semibold leading-tight xl:text-4xl">Coordinate disaster response as one team.</h2>
          <p className="mt-3 text-white/75">
            Drill-based response planning for district control rooms in Pakistan and India, with the collaboration tools your team needs every day.
          </p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {POINTS.map((p) => (
              <li key={p.title} className="rounded-xl bg-white/[0.07] p-4 ring-1 ring-white/10 backdrop-blur-sm">
                <p.icon className="h-5 w-5 text-[#f6b13d]" aria-hidden />
                <p className="mt-2 text-sm font-semibold">{p.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-white/70">{p.text}</p>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-10 text-xs text-white/55">Drill system: incidents and facilities are simulated.</p>
      </section>
      <main id="main" className="flex flex-col justify-center px-4 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Logo size={34} />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

export function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement> & { className: string }) {
  const [show, setShow] = React.useState(false);
  return (
    <div className="relative">
      <input {...props} type={show ? 'text' : 'password'} className={`${props.className} pr-16`} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute inset-y-0 right-0 my-1 mr-1 rounded px-2.5 text-xs font-medium text-ink-2 hover:bg-neutral-soft hover:text-ink"
        aria-pressed={show}
      >
        {show ? 'Hide' : 'Show'}
        <span className="sr-only"> password</span>
      </button>
    </div>
  );
}
