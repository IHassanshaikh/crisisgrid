'use client';

import React from 'react';
import Link from 'next/link';
import { CONTACT } from '@/lib/contact';
import { InfoPage } from '@/components/InfoPage';

export default function TermsPage() {
  return (
    <InfoPage title="Terms and Conditions" intro="The rules for using CrisisGrid. Please read them before creating an account." updated="28 November 2026">
      <h2>1. A drill and coordination tool, not an emergency service</h2>
      <p>
        CrisisGrid is for planning, training and team coordination. Every incident in it is simulated, and facility data is synthetic. It is not connected
        to any official warning system and must not be relied on in a real emergency. <strong>In an emergency, call Rescue 1122 or 115 in Pakistan, or 112
        in India.</strong>
      </p>

      <h2>2. Your account</h2>
      <ul>
        <li>Give accurate details when you sign up and keep your password private. You are responsible for activity under your account.</li>
        <li>New accounts start with the Team member role. The founder decides who gets other roles and can deactivate accounts that break these terms.</li>
        <li>Tell us straight away if you think someone else has used your account.</li>
      </ul>

      <h2>3. Acceptable use</h2>
      <ul>
        <li>Use chat, tasks and email drafting for legitimate work. No harassment, spam, illegal content or impersonation.</li>
        <li>Do not try to access data your role does not allow, probe the service for weaknesses, or overload it.</li>
        <li>Do not upload or type in sensitive personal data you have no right to share.</li>
      </ul>

      <h2>4. AI-generated content</h2>
      <p>
        AI drafts (summaries, translations and emails) can be wrong. They are clearly labelled and always editable. You are responsible for checking any AI
        output, including names, dates and [placeholders], before you send or rely on it. CrisisGrid never sends email on your behalf.
      </p>

      <h2>5. Approvals and records</h2>
      <p>
        Plans, public advisories and outreach emails require a human approval, and important actions are written to an append-only activity log that
        authorised reviewers can read.
      </p>

      <h2>6. Availability and changes</h2>
      <p>
        We provide CrisisGrid as it is, without guarantees of availability or fitness for a particular purpose. Demo data may be reset. We may update these
        terms; the date above shows the latest version.
      </p>

      <h2>7. Liability</h2>
      <p>
        To the extent the law allows, we are not liable for losses arising from use of the service, including decisions made using simulated data or AI
        output.
      </p>

      <h2>8. Contact</h2>
      <p>
        <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a> · <a href={`tel:${CONTACT.phoneHref}`}>{CONTACT.phone}</a>. See also the{' '}
        <Link href="/privacy">Privacy Policy</Link>.
      </p>
    </InfoPage>
  );
}
