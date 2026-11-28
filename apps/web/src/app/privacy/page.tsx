'use client';

import React from 'react';
import Link from 'next/link';
import { CONTACT } from '@/lib/contact';
import { InfoPage } from '@/components/InfoPage';

export default function PrivacyPage() {
  return (
    <InfoPage title="Privacy Policy" intro="What CrisisGrid stores about you, why, and who can see it." updated="28 November 2026">
      <h2>What we store</h2>
      <ul>
        <li>
          <strong>Your account:</strong> full name, username, email address, optional team and short bio, your role, and a salted scrypt hash of your
          password (never the password itself).
        </li>
        <li>
          <strong>Sign-in sessions:</strong> a random session token, stored on the server only as a SHA-256 hash, which expires after a set number of
          hours. Your browser keeps the token in local storage so you stay signed in.
        </li>
        <li>
          <strong>Your work:</strong> tasks you create or are assigned, updates and comments, your personal to-do items, chat messages, notifications and
          email drafts you choose to save.
        </li>
        <li>
          <strong>Activity log:</strong> an append-only record of actions such as sign-ins, approvals and task changes, kept for accountability.
        </li>
        <li>
          <strong>Presence:</strong> whether you have CrisisGrid open right now, and when you were last seen.
        </li>
      </ul>

      <h2>Who can see it</h2>
      <ul>
        <li>Your name, username, role, team, email, bio and online status are visible to other signed-in users in People and Chat.</li>
        <li>Chat messages are visible only to the sender and the recipient.</li>
        <li>Your to-do list and saved email drafts are visible only to you.</li>
        <li>Tasks are visible to the assignee, the person who set them, coordinators, the founder and the auditor.</li>
      </ul>

      <h2>AI processing</h2>
      <p>
        When you use the AI Email Agent, the brief you type (recipient, purpose, context and instructions) and your name and role are sent to the AI model
        configured by the operator: Google Gemini, or an open-weight model running on the operator&apos;s own machine (Ollama). If Gemini is used,
        Google&apos;s terms apply to that request. Do not put passwords, health records or other sensitive personal data in an email brief.
      </p>

      <h2>Third-party data</h2>
      <p>
        Live air-quality and weather readings come from the World Air Quality Index Project and Open-Meteo. The CrisisGrid server requests them by place,
        not by user; none of your personal data is sent to them.
      </p>

      <h2>Cookies and tracking</h2>
      <p>CrisisGrid uses no advertising or analytics cookies and no third-party trackers.</p>

      <h2>Retention and your choices</h2>
      <ul>
        <li>You can edit your profile and change your password at any time from My profile.</li>
        <li>You can delete your to-do items and saved drafts yourself.</li>
        <li>The founder can deactivate an account, which signs it out everywhere. To ask for your account data to be removed, contact us.</li>
        <li>This is a drill system: demo databases may be reset, which removes their data.</li>
      </ul>

      <h2>Contact</h2>
      <p>
        Questions about privacy: <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a> or <a href={`tel:${CONTACT.phoneHref}`}>{CONTACT.phone}</a>. See also our{' '}
        <Link href="/terms">Terms and Conditions</Link>.
      </p>
    </InfoPage>
  );
}
