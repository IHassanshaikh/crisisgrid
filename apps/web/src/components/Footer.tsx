import React from 'react';
import Link from 'next/link';
import { Mail, Phone } from 'lucide-react';
import { CONTACT } from '@/lib/contact';
import { Logo } from './Logo';

const LINKS = [
  { href: '/about', label: 'About Us' },
  { href: '/contact', label: 'Contact Us' },
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/terms', label: 'Terms and Conditions' },
];

export function Footer() {
  return (
    <footer className="mt-12 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-8 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <Logo size={28} />
          <p className="mt-3 max-w-sm text-sm text-ink-2">
            Human-approved disaster response drills and team coordination for Pakistan and India. Every incident here is simulated.
          </p>
        </div>
        <nav aria-label="Footer">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Company</p>
          <ul className="mt-3 space-y-2 text-sm">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="inline-block py-0.5 text-ink-2 transition-colors hover:text-accent">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Get in touch</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <a href={`tel:${CONTACT.phoneHref}`} className="inline-flex items-center gap-2 py-0.5 text-ink-2 transition-colors hover:text-accent">
                <Phone className="h-4 w-4" aria-hidden /> {CONTACT.phone}
              </a>
            </li>
            <li>
              <a href={`mailto:${CONTACT.email}`} className="inline-flex items-center gap-2 break-all py-0.5 text-ink-2 transition-colors hover:text-accent">
                <Mail className="h-4 w-4 shrink-0" aria-hidden /> {CONTACT.email}
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-ink-3">
          <p>© {new Date().getFullYear()} CrisisGrid. Drill system: incidents and facilities are simulated.</p>
          <p>District populations: PBS Census 2023 and Census of India 2011.</p>
        </div>
      </div>
    </footer>
  );
}
