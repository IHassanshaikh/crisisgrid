/**
 * AI email drafting agent.
 *
 * POST /api/email/generate   ask the AI model (via the agent service) to write a draft. Nothing is stored
 *                            and nothing is sent. If no model is configured, or it fails, this returns an
 *                            error: a template is never passed off as AI output.
 * GET/POST/PATCH/DELETE /api/email/drafts   the user's own saved drafts.
 */
import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { all, one, run } from '../db';
import { checkLoginRate, currentUser, requireRole } from '../lib/auth';
import { postToAgents } from '../lib/agentBridge';
import { handler, HttpError, parse } from '../lib/http';
import { recordAuditEvent } from '../middleware/audit';

export const emailRouter = Router();
emailRouter.use(requireRole());

const ROLE_NAME: Record<string, string> = {
  coordinator: 'Coordinator',
  field_responder: 'Field responder',
  founder: 'Founder',
  auditor: 'Auditor',
  member: 'Team member',
};

const GenerateSchema = z.object({
  recipient: z.string().trim().min(2, 'Who is this email to?').max(160),
  subject: z.string().trim().max(160).default(''),
  purpose: z.string().trim().min(5, 'Describe the purpose in a few words (at least 5 characters).').max(600),
  context: z.string().trim().max(3000).default(''),
  tone: z.enum(['formal', 'friendly', 'urgent', 'persuasive', 'apologetic']).default('formal'),
  length: z.enum(['short', 'medium', 'long']).default('medium'),
  instructions: z.string().trim().max(1000).default(''),
  previous_body: z.string().max(6000).optional(),
});

interface AgentDraft {
  subject: string;
  body: string;
  provider: string;
  model_name: string;
  tokens_in: number;
  tokens_out: number;
  duration_ms: number;
}

emailRouter.post(
  '/generate',
  handler(async (req, res) => {
    const me = currentUser(req);
    const body = parse(GenerateSchema, req.body);
    // Each call spends AI quota: cap it per person (30 drafts per 15 minutes).
    checkLoginRate(`email|${me.id}`, 30, 'You have generated a lot of drafts. Please wait a few minutes and try again.');
    const draft = await postToAgents<AgentDraft>('/email/draft', {
      ...body,
      sender_name: me.display_name,
      sender_role: ROLE_NAME[me.role] ?? me.role,
      sender_team: me.team,
    });
    recordAuditEvent(me, 'email_draft_generated', 'email_drafts', 'generated', {
      model: draft.model_name,
      tokens_in: draft.tokens_in,
      tokens_out: draft.tokens_out,
      regenerate: Boolean(body.previous_body),
    });
    res.json({ ...draft, generated_at: new Date().toISOString() });
  }),
);

const DraftSchema = z.object({
  recipient: z.string().trim().min(1, 'Add a recipient.').max(160),
  subject: z.string().trim().min(1, 'Add a subject.').max(200),
  body: z.string().trim().min(1, 'The email is empty.').max(8000),
  purpose: z.string().trim().max(600).default(''),
  context: z.string().trim().max(3000).default(''),
  tone: z.string().trim().max(20).default('formal'),
  instructions: z.string().trim().max(1000).default(''),
  model_name: z.string().trim().max(120).nullable().default(null),
});

function own(userId: string, id: string) {
  const row = one('SELECT * FROM email_drafts WHERE id = ? AND user_id = ?', id, userId);
  if (!row) throw new HttpError(404, 'Draft not found.');
  return row;
}

emailRouter.get(
  '/drafts',
  handler((req, res) => {
    const me = currentUser(req);
    res.json(all('SELECT * FROM email_drafts WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100', me.id));
  }),
);

emailRouter.post(
  '/drafts',
  handler((req, res) => {
    const me = currentUser(req);
    const d = parse(DraftSchema, req.body);
    const id = randomUUID();
    const now = new Date().toISOString();
    run(
      `INSERT INTO email_drafts (id, user_id, recipient, subject, body, purpose, context, tone, instructions, model_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, me.id, d.recipient, d.subject, d.body, d.purpose, d.context, d.tone, d.instructions, d.model_name, now, now,
    );
    res.status(201).json(own(me.id, id));
  }),
);

emailRouter.patch(
  '/drafts/:id',
  handler((req, res) => {
    const me = currentUser(req);
    const before = own(me.id, String(req.params.id)) as Record<string, string>;
    const d = parse(DraftSchema.partial(), req.body);
    run(
      'UPDATE email_drafts SET recipient = ?, subject = ?, body = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      d.recipient ?? before.recipient, d.subject ?? before.subject, d.body ?? before.body, new Date().toISOString(), before.id, me.id,
    );
    res.json(own(me.id, before.id));
  }),
);

emailRouter.delete(
  '/drafts/:id',
  handler((req, res) => {
    const me = currentUser(req);
    const row = own(me.id, String(req.params.id));
    run('DELETE FROM email_drafts WHERE id = ? AND user_id = ?', row.id as string, me.id);
    res.json({ ok: true });
  }),
);
