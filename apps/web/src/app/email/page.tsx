'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, FileText, Mail, RefreshCw, Save, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { api, ApiError, fieldErrors } from '@/lib/api';
import { useRequireRole } from '@/lib/auth';
import { modelLabel, shortDateTime } from '@/lib/format';
import type { EmailDraft, EmailRequest, EmailTone, GeneratedEmail } from '@/lib/types';
import { CommandHeader } from '@/components/CommandHeader';
import { InfoTip } from '@/components/Tooltip';
import { Button, Card, Field, Notice, PageHeader, Spinner, cx, inputClass, selectClass } from '@/components/ui';

const TONES: Array<[EmailTone, string]> = [
  ['formal', 'Formal'],
  ['friendly', 'Friendly'],
  ['urgent', 'Urgent'],
  ['persuasive', 'Persuasive'],
  ['apologetic', 'Apologetic'],
];

const EMPTY: EmailRequest = { recipient: '', subject: '', purpose: '', context: '', tone: 'formal', length: 'medium', instructions: '' };

interface Editor {
  subject: string;
  body: string;
  recipient: string;
  model_name: string | null;
  /** The text the AI produced, to show whether it was edited by hand. */
  generated_body: string | null;
  meta: Pick<GeneratedEmail, 'tokens_in' | 'tokens_out' | 'duration_ms' | 'generated_at'> | null;
  saved_id: string | null;
}

export default function EmailAgentPage() {
  const user = useRequireRole();
  const [req, setReq] = useState<EmailRequest>(EMPTY);
  const [touched, setTouched] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [editor, setEditor] = useState<Editor | null>(null);
  const [drafts, setDrafts] = useState<EmailDraft[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const loadDrafts = useCallback(() => {
    api.emailDrafts().then(setDrafts).catch(() => setDrafts([]));
  }, []);

  useEffect(() => {
    if (!user) return;
    loadDrafts();
    // Prefill from other screens, e.g. Founder Studio's partner outreach.
    const p = new URLSearchParams(window.location.search);
    if (p.get('recipient') || p.get('purpose')) {
      setReq((r) => ({
        ...r,
        recipient: p.get('recipient') ?? r.recipient,
        subject: p.get('subject') ?? r.subject,
        purpose: p.get('purpose') ?? r.purpose,
        context: p.get('context') ?? r.context,
      }));
    }
  }, [user, loadDrafts]);

  const local: Record<string, string> = {};
  if (touched && req.recipient.trim().length < 2) local.recipient = 'Who is this email to?';
  if (touched && req.purpose.trim().length < 5) local.purpose = 'Describe the purpose in a few words (at least 5 characters).';
  const err = (k: string) => local[k] ?? serverErrors[k] ?? null;

  async function generate(again = false) {
    setTouched(true);
    if (req.recipient.trim().length < 2 || req.purpose.trim().length < 5) return;
    setGenerating(true);
    setError(null);
    setNotice(null);
    setServerErrors({});
    try {
      const out = await api.generateEmail({
        ...req,
        recipient: req.recipient.trim(),
        purpose: req.purpose.trim(),
        previous_body: again && editor ? editor.body : undefined,
      });
      setEditor({
        subject: out.subject,
        body: out.body,
        recipient: req.recipient.trim(),
        model_name: out.model_name,
        generated_body: out.body,
        meta: out,
        saved_id: null,
      });
    } catch (e) {
      setServerErrors(fieldErrors(e));
      setError(e instanceof ApiError ? e.message : 'The AI agent could not write a draft.');
    } finally {
      setGenerating(false);
    }
  }

  async function copy() {
    if (!editor) return;
    const text = `Subject: ${editor.subject}\n\n${editor.body}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function save() {
    if (!editor) return;
    setSaving(true);
    setError(null);
    try {
      if (editor.saved_id) {
        await api.updateEmailDraft(editor.saved_id, { recipient: editor.recipient, subject: editor.subject, body: editor.body });
        setNotice('Draft updated.');
      } else {
        const d = await api.saveEmailDraft({
          recipient: editor.recipient,
          subject: editor.subject,
          body: editor.body,
          purpose: req.purpose,
          context: req.context,
          tone: req.tone,
          instructions: req.instructions,
          model_name: editor.model_name,
        });
        setEditor({ ...editor, saved_id: d.id });
        setNotice('Draft saved to your account.');
      }
      loadDrafts();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the draft.');
    } finally {
      setSaving(false);
    }
  }

  function openDraft(d: EmailDraft) {
    setReq({ ...EMPTY, recipient: d.recipient, subject: d.subject, purpose: d.purpose, context: d.context, tone: (d.tone as EmailTone) || 'formal', instructions: d.instructions });
    setEditor({ subject: d.subject, body: d.body, recipient: d.recipient, model_name: d.model_name, generated_body: null, meta: null, saved_id: d.id });
    setNotice(null);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function removeDraft(id: string) {
    setConfirmDelete(null);
    try {
      await api.deleteEmailDraft(id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not delete the draft.');
      return;
    }
    if (editor?.saved_id === id) setEditor((e) => (e ? { ...e, saved_id: null } : e));
    loadDrafts();
  }

  if (!user) {
    return (
      <main id="main" className="p-8">
        <Spinner />
      </main>
    );
  }

  const edited = editor?.generated_body != null && editor.body !== editor.generated_body;
  const mailto =
    editor && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editor.recipient)
      ? `mailto:${editor.recipient}?subject=${encodeURIComponent(editor.subject)}&body=${encodeURIComponent(editor.body)}`
      : null;
  const notConfigured = error?.includes('not configured');

  return (
    <>
      <CommandHeader />
      <main id="main" className="mx-auto max-w-[1440px] space-y-5 p-4 md:p-6">
        <PageHeader
          icon={Sparkles}
          title="AI Email Agent"
          description="Tell the agent who the email is for and what it should achieve. It writes a professional draft you can regenerate, edit, copy and save."
          help={
            <InfoTip>
              Drafts are written live by the configured AI model (Gemini or a local Ollama model). The agent is told not to invent facts: missing details
              appear as [placeholders]. CrisisGrid never sends email for you.
            </InfoTip>
          }
        />

        <div className="grid gap-5 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
          <Card className="cg-rise p-5" aria-labelledby="brief-h">
            <h2 id="brief-h" className="text-base font-semibold text-ink">
              Brief the agent
            </h2>
            <form
              className="mt-4 space-y-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                generate(false);
              }}
            >
              <Field label="Recipient" hint="A name, organisation or email address." error={err('recipient')}>
                {(p) => (
                  <input {...p} className={inputClass} placeholder="e.g. Edhi Foundation, Karachi office" value={req.recipient} maxLength={160} onChange={(e) => setReq({ ...req, recipient: e.target.value })} />
                )}
              </Field>
              <Field label="Subject (optional)" hint="Leave blank and the agent writes one.">
                {(p) => <input {...p} className={inputClass} value={req.subject} maxLength={160} onChange={(e) => setReq({ ...req, subject: e.target.value })} />}
              </Field>
              <Field label="Purpose" error={err('purpose')}>
                {(p) => (
                  <textarea
                    {...p}
                    rows={2}
                    className={inputClass}
                    placeholder="e.g. Ask for a 20-minute call about hosting a cooling point in Malir"
                    value={req.purpose}
                    maxLength={600}
                    onChange={(e) => setReq({ ...req, purpose: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Context (optional)" hint="Facts the email may use. The agent will not add others.">
                {(p) => (
                  <textarea {...p} rows={3} className={inputClass} value={req.context} maxLength={3000} onChange={(e) => setReq({ ...req, context: e.target.value })} />
                )}
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tone">
                  {(p) => (
                    <select {...p} className={selectClass} value={req.tone} onChange={(e) => setReq({ ...req, tone: e.target.value as EmailTone })}>
                      {TONES.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Length">
                  {(p) => (
                    <select {...p} className={selectClass} value={req.length} onChange={(e) => setReq({ ...req, length: e.target.value as EmailRequest['length'] })}>
                      <option value="short">Short</option>
                      <option value="medium">Medium</option>
                      <option value="long">Long</option>
                    </select>
                  )}
                </Field>
              </div>
              <Field label="Extra instructions (optional)" hint="e.g. Mention we can meet in person; keep it under 100 words.">
                {(p) => <input {...p} className={inputClass} value={req.instructions} maxLength={1000} onChange={(e) => setReq({ ...req, instructions: e.target.value })} />}
              </Field>
              <Button type="submit" variant="primary" size="lg" className="w-full" busy={generating}>
                {!generating && <Wand2 className="h-4 w-4" aria-hidden />}
                {generating ? 'Writing your email…' : 'Generate email'}
              </Button>
            </form>
          </Card>

          <div className="space-y-5">
            <Card className="cg-rise p-5" aria-labelledby="draft-h" aria-busy={generating}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="draft-h" className="text-base font-semibold text-ink">
                  Draft
                </h2>
                {editor && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden />
                    {editor.model_name ? `Written by AI · ${modelLabel(editor.model_name)}` : 'Saved draft'}
                    {edited && ' · edited by you'}
                  </span>
                )}
              </div>

              <div role="status" aria-live="polite" className="mt-3 space-y-3">
                {error && (
                  <Notice tone="danger" title={notConfigured ? 'The AI model is not set up' : 'No draft was written'}>
                    {error}
                    {notConfigured && (
                      <span className="mt-1 block">
                        Set <code>LLM_PROVIDER=gemini</code> and <code>GEMINI_API_KEY</code> (free key from Google AI Studio) in the project&apos;s <code>.env</code>, or{' '}
                        <code>LLM_PROVIDER=ollama</code> with a local model, then restart the agent service.
                      </span>
                    )}
                  </Notice>
                )}
                {notice && <Notice tone="ok">{notice}</Notice>}
              </div>

              {generating && (
                <div className="mt-4 space-y-3" aria-hidden>
                  <div className="h-9 animate-pulse rounded-md bg-neutral-soft" />
                  <div className="h-48 animate-pulse rounded-md bg-neutral-soft" />
                  <p className="text-sm text-ink-3">The AI agent is writing. This usually takes 3 to 10 seconds.</p>
                </div>
              )}

              {!generating && !editor && !error && (
                <div className="mt-4 rounded-xl border border-dashed border-line-strong p-8 text-center">
                  <Mail className="mx-auto h-8 w-8 text-ink-3" aria-hidden />
                  <p className="mt-2 font-medium text-ink">Your draft appears here</p>
                  <p className="mt-1 text-sm text-ink-3">Fill in the brief and press Generate email.</p>
                </div>
              )}

              {!generating && editor && (
                <div className="mt-4 space-y-3">
                  <Field label="To">
                    {(p) => <input {...p} className={inputClass} value={editor.recipient} maxLength={160} onChange={(e) => setEditor({ ...editor, recipient: e.target.value })} />}
                  </Field>
                  <Field label="Subject">
                    {(p) => <input {...p} className={inputClass} value={editor.subject} maxLength={200} onChange={(e) => setEditor({ ...editor, subject: e.target.value })} />}
                  </Field>
                  <Field label="Email">
                    {(p) => (
                      <textarea
                        {...p}
                        rows={14}
                        className={cx(inputClass, 'font-[inherit] leading-relaxed')}
                        value={editor.body}
                        maxLength={8000}
                        onChange={(e) => setEditor({ ...editor, body: e.target.value })}
                      />
                    )}
                  </Field>
                  {editor.meta && (
                    <p className="text-xs text-ink-3">
                      Generated {shortDateTime(editor.meta.generated_at)} in {(editor.meta.duration_ms / 1000).toFixed(1)} s · {editor.meta.tokens_in} tokens in /{' '}
                      {editor.meta.tokens_out} out. Check names, dates and [placeholders] before sending.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="primary" onClick={save} busy={saving} disabled={!editor.recipient.trim() || !editor.subject.trim() || !editor.body.trim()}>
                      {!saving && <Save className="h-4 w-4" aria-hidden />}
                      {editor.saved_id ? 'Save changes' : 'Save draft'}
                    </Button>
                    <Button onClick={copy}>
                      {copied ? <Check className="h-4 w-4 text-ok" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                      {copied ? 'Copied' : 'Copy'}
                    </Button>
                    <Button onClick={() => generate(true)} busy={generating} disabled={req.purpose.trim().length < 5}>
                      <RefreshCw className="h-4 w-4" aria-hidden /> Regenerate
                    </Button>
                    {mailto && (
                      <a href={mailto} className="inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-medium text-ink-2 hover:bg-neutral-soft hover:text-ink">
                        <Mail className="h-4 w-4" aria-hidden /> Open in mail app
                      </a>
                    )}
                  </div>
                </div>
              )}
            </Card>

            <Card className="p-5" aria-labelledby="saved-h">
              <h2 id="saved-h" className="flex items-center gap-1 text-base font-semibold text-ink">
                Saved drafts
                <InfoTip>Only you can see your saved drafts. Open one to keep editing.</InfoTip>
              </h2>
              {!drafts && <Spinner />}
              {drafts?.length === 0 && <p className="mt-2 text-sm text-ink-3">No saved drafts yet.</p>}
              <ul className="mt-2 divide-y divide-line">
                {drafts?.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 py-2.5">
                    <FileText className="h-5 w-5 shrink-0 text-ink-3" aria-hidden />
                    <button type="button" onClick={() => openDraft(d)} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-sm font-medium text-ink hover:text-accent">{d.subject}</span>
                      <span className="block truncate text-xs text-ink-3">
                        To {d.recipient} · {shortDateTime(d.updated_at)}
                        {d.model_name ? ' · AI draft' : ''}
                      </span>
                    </button>
                    {confirmDelete === d.id ? (
                      <span className="flex items-center gap-1">
                        <Button size="sm" variant="danger" onClick={() => removeDraft(d.id)}>
                          Delete
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>
                          Keep
                        </Button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(d.id)}
                        className="rounded p-1.5 text-ink-3 hover:bg-danger-soft hover:text-danger"
                        aria-label={`Delete draft “${d.subject}”`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      </main>
    </>
  );
}
