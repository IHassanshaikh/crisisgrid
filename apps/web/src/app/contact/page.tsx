'use client';

import React, { useState } from 'react';
import { Mail, Phone, Send } from 'lucide-react';
import { CONTACT } from '@/lib/contact';
import { InfoPage } from '@/components/InfoPage';
import { Card, Field, inputClass } from '@/components/ui';

export default function ContactPage() {
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const ready = name.trim().length > 1 && message.trim().length > 5;
  // The form writes an email in the visitor's own mail app: nothing is stored or sent by CrisisGrid.
  const href = `mailto:${CONTACT.email}?subject=${encodeURIComponent(subject.trim() || `CrisisGrid enquiry from ${name.trim()}`)}&body=${encodeURIComponent(
    `${message.trim()}\n\n— ${name.trim()}`,
  )}`;

  return (
    <InfoPage title="Contact Us" intro="Questions about CrisisGrid, a demo for your organisation, or a partnership? We would like to hear from you." wide>
      <div className="not-prose grid gap-5 md:grid-cols-2">
        <a href={`tel:${CONTACT.phoneHref}`} className="cg-lift cg-card flex items-center gap-4 rounded-xl border border-line bg-surface p-5 no-underline">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Phone className="h-6 w-6" aria-hidden />
          </span>
          <span>
            <span className="block text-sm text-ink-3">Call us</span>
            <span className="block text-lg font-semibold text-ink">{CONTACT.phone}</span>
          </span>
        </a>
        <a href={`mailto:${CONTACT.email}`} className="cg-lift cg-card flex items-center gap-4 rounded-xl border border-line bg-surface p-5 no-underline">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Mail className="h-6 w-6" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block text-sm text-ink-3">Email us</span>
            <span className="block break-all text-lg font-semibold text-ink">{CONTACT.email}</span>
          </span>
        </a>
      </div>

      <Card className="mt-6 p-5">
        <h2 className="!mt-0">Write to us</h2>
        <p className="text-sm">Fill this in and we will open it as an email in your own mail app, ready to send.</p>
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) window.location.href = href;
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Your name">{(p) => <input {...p} className={inputClass} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}</Field>
            <Field label="Subject (optional)">{(p) => <input {...p} className={inputClass} value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} />}</Field>
          </div>
          <Field label="Message">{(p) => <textarea {...p} rows={5} className={inputClass} value={message} maxLength={3000} onChange={(e) => setMessage(e.target.value)} />}</Field>
          <button
            type="submit"
            disabled={!ready}
            className="inline-flex h-11 items-center gap-2 rounded-md bg-accent px-5 text-sm font-medium text-white shadow-sm transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden /> Open in my email app
          </button>
        </form>
      </Card>

      <p className="text-sm">
        <strong>In an emergency</strong>, do not use CrisisGrid or this contact page. Call your local emergency number: Rescue 1122 or 115 in Pakistan,
        112 in India.
      </p>
    </InfoPage>
  );
}
