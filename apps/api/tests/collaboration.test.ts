import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { cleanupDb, mockAgents, useTempDb } from './helpers';

const dbPath = useTempDb('collab');

let app: typeof import('../src/index').app;
let db: typeof import('../src/db').db;
const tok: Record<string, string> = {};
const agentCalls: Array<Record<string, unknown>> = [];
let agentMode: 'ok' | 'unconfigured' = 'ok';

async function login(username: string, password = 'crisisgrid-demo') {
  const res = await request(app).post('/api/auth/login').send({ username, password });
  expect(res.status).toBe(200);
  return res.body.token as string;
}
const as = (who: string) => ({ Authorization: `Bearer ${tok[who]}` });

beforeAll(async () => {
  const realFetch = globalThis.fetch;
  mockAgents({});
  // Replace the email endpoint with a canned live reply, or the "not configured" error.
  const { vi } = await import('vitest');
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === 'http://agents.test/email/draft') {
      const body = JSON.parse(String(init?.body));
      agentCalls.push(body);
      if (agentMode === 'unconfigured') {
        return new Response(JSON.stringify({ detail: 'The AI model is not configured. Add GEMINI_API_KEY to .env.' }), { status: 503 });
      }
      return new Response(
        JSON.stringify({ subject: 'Pilot call', body: `Dear ${body.recipient},\n\nHello.\n\nRegards,\n${body.sender_name}`, provider: 'gemini', model_name: 'gemini:test', tokens_in: 50, tokens_out: 30, duration_ms: 900 }),
        { status: 200 },
      );
    }
    return realFetch(input, init);
  });
  ({ db } = await import('../src/db'));
  ({ app } = await import('../src/index'));
  for (const u of ['coordinator', 'field', 'founder', 'auditor']) tok[u] = await login(u);
});

afterAll(() => {
  db?.close();
  cleanupDb(dbPath);
});

describe('sign-up', () => {
  it('validates the form and explains each problem', async () => {
    const res = await request(app).post('/api/auth/register').send({ display_name: 'N', username: 'a b', email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.details.fieldErrors)).toEqual(expect.arrayContaining(['display_name', 'username', 'email']));
    const weak = await request(app)
      .post('/api/auth/register')
      .send({ display_name: 'Nadia Shah', username: 'nadia', email: 'nadia@example.org', password: 'onlyletters' });
    expect(weak.status).toBe(400);
    expect(weak.body.details.fieldErrors.password[0]).toMatch(/letter and one number/);
  });

  it('creates a Team member account, signs it in, and tells the founder', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ display_name: 'Nadia Shah', username: 'nadia', email: 'Nadia@Example.org', password: 'heatwave2026', team: 'Volunteers' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ username: 'nadia', role: 'member', team: 'Volunteers' });
    tok.nadia = res.body.token;
    expect((await request(app).get('/api/auth/me').set(as('nadia'))).body.profile.email).toBe('nadia@example.org');
    const n = await request(app).get('/api/notifications').set(as('founder'));
    expect(n.body.items[0].title).toBe('Nadia Shah joined CrisisGrid');
  });

  it('refuses duplicates and lets people sign in with their email', async () => {
    const dupe = await request(app).post('/api/auth/register').send({ display_name: 'Other', username: 'NADIA', email: 'x@example.org', password: 'heatwave2026' });
    expect(dupe.status).toBe(409);
    expect(dupe.body.details.fieldErrors.username).toBeTruthy();
    const dupeEmail = await request(app).post('/api/auth/register').send({ display_name: 'Other', username: 'other', email: 'NADIA@example.org', password: 'heatwave2026' });
    expect(dupeEmail.status).toBe(409);
    expect((await request(app).post('/api/auth/login').send({ username: 'nadia@example.org', password: 'heatwave2026' })).status).toBe(200);
  });

  it('keeps new members out of incident and mission data', async () => {
    expect((await request(app).get('/api/incidents').set(as('nadia'))).status).toBe(403);
    expect((await request(app).get('/api/missions').set(as('nadia'))).status).toBe(403);
    expect((await request(app).get('/api/founder/latest').set(as('nadia'))).status).toBe(403);
  });
});

describe('directory and roles', () => {
  it('lists real accounts without password hashes', async () => {
    const res = await request(app).get('/api/users').set(as('field'));
    expect(res.status).toBe(200);
    expect(res.body.map((u: { username: string }) => u.username)).toEqual(expect.arrayContaining(['coordinator', 'nadia']));
    expect(JSON.stringify(res.body)).not.toContain('scrypt');
    expect((await request(app).get('/api/users')).status).toBe(401);
  });

  it('lets only the founder change roles, never their own', async () => {
    const nadia = (await request(app).get('/api/users').set(as('founder'))).body.find((u: { username: string }) => u.username === 'nadia');
    expect((await request(app).patch(`/api/users/${nadia.id}/role`).set(as('coordinator')).send({ role: 'coordinator' })).status).toBe(403);
    expect((await request(app).patch('/api/users/u-founder/role').set(as('founder')).send({ role: 'member' })).status).toBe(400);
    expect((await request(app).patch(`/api/users/${nadia.id}/role`).set(as('founder')).send({ role: 'superuser' })).status).toBe(400);
    const ok = await request(app).patch(`/api/users/${nadia.id}/role`).set(as('founder')).send({ role: 'field_responder' });
    expect(ok.body.role).toBe('field_responder');
    expect((await request(app).get('/api/missions').set(as('nadia'))).status).toBe(200);
    const n = await request(app).get('/api/notifications').set(as('nadia'));
    expect(n.body.items[0].title).toBe('Your role is now Field responder');
  });

  it('updates your own profile and password', async () => {
    const p = await request(app).patch('/api/users/me').set(as('nadia')).send({ bio: 'Heat volunteer', team: 'Lyari volunteers' });
    expect(p.body).toMatchObject({ bio: 'Heat volunteer', team: 'Lyari volunteers' });
    expect((await request(app).post('/api/users/me/password').set(as('nadia')).send({ current_password: 'wrong', new_password: 'newpass123' })).status).toBe(400);
    expect((await request(app).post('/api/users/me/password').set(as('nadia')).send({ current_password: 'heatwave2026', new_password: 'newpass123' })).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ username: 'nadia', password: 'newpass123' })).status).toBe(200);
  });
});

describe('team tasks', () => {
  let taskId = '';

  it('lets managers assign work, but not other roles', async () => {
    const bad = await request(app).post('/api/tasks').set(as('coordinator')).send({ title: 'x', assigned_to: 'u-field' });
    expect(bad.status).toBe(400);
    expect((await request(app).post('/api/tasks').set(as('field')).send({ title: 'Check depot', assigned_to: 'u-field' })).status).toBe(403);
    expect((await request(app).post('/api/tasks').set(as('auditor')).send({ title: 'Check depot', assigned_to: 'u-field' })).status).toBe(403);
    const res = await request(app)
      .post('/api/tasks')
      .set(as('coordinator'))
      .send({ title: 'Re-verify Malir cooling centre', description: 'Call the site and confirm power.', priority: 'urgent', deadline: '2030-01-01T10:00:00Z', assigned_to: 'u-field' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'pending', assignee_name: 'Bilal Ahmed', creator_name: 'Ayesha Khan' });
    taskId = res.body.id;
    const n = await request(app).get('/api/notifications').set(as('field'));
    expect(n.body.items[0]).toMatchObject({ kind: 'task_assigned', link: `/tasks?open=${taskId}` });
  });

  it('shows each person only the tasks they may see', async () => {
    expect((await request(app).get('/api/tasks').set(as('field'))).body.map((t: { id: string }) => t.id)).toContain(taskId);
    expect((await request(app).get(`/api/tasks/${taskId}`).set(as('nadia'))).status).toBe(404);
    expect((await request(app).get('/api/tasks?scope=all').set(as('nadia'))).body).toHaveLength(0);
    expect((await request(app).get('/api/tasks?scope=all').set(as('auditor'))).body).toHaveLength(1);
    expect((await request(app).get('/api/tasks?scope=all&q=Malir').set(as('founder'))).body).toHaveLength(1);
    expect((await request(app).get('/api/tasks?scope=all&q=nothing').set(as('founder'))).body).toHaveLength(0);
  });

  it('lets the assignee report progress but not close the task', async () => {
    expect((await request(app).post(`/api/tasks/${taskId}/status`).set(as('field')).send({ status: 'completed' })).status).toBe(403);
    expect((await request(app).post(`/api/tasks/${taskId}/status`).set(as('field')).send({ status: 'in_progress', progress: 40 })).body.progress).toBe(40);
    const review = await request(app).post(`/api/tasks/${taskId}/status`).set(as('field')).send({ status: 'under_review', note: 'Power confirmed' });
    expect(review.body.status).toBe('under_review');
    const n = await request(app).get('/api/notifications').set(as('coordinator'));
    expect(n.body.items[0].title).toBe('Re-verify Malir cooling centre: Under review');
    expect((await request(app).get('/api/workspace/summary').set(as('coordinator'))).body.tasks.awaiting_my_review).toBe(1);
  });

  it('records comments and the full history; the auditor stays read-only', async () => {
    expect((await request(app).post(`/api/tasks/${taskId}/comments`).set(as('auditor')).send({ note: 'hi' })).status).toBe(403);
    expect((await request(app).post(`/api/tasks/${taskId}/status`).set(as('auditor')).send({ status: 'completed' })).status).toBe(403);
    expect((await request(app).post(`/api/tasks/${taskId}/comments`).set(as('coordinator')).send({ note: 'Thanks, checking now' })).status).toBe(201);
    expect((await request(app).post(`/api/tasks/${taskId}/status`).set(as('coordinator')).send({ status: 'completed' })).body).toMatchObject({ status: 'completed', progress: 100 });
    const detail = await request(app).get(`/api/tasks/${taskId}`).set(as('field'));
    expect(detail.body.updates.map((u: { kind: string }) => u.kind)).toEqual(['created', 'status', 'status', 'comment', 'status']);
    expect(detail.body.permissions).toMatchObject({ complete: false, update_progress: true });
    expect((await request(app).post(`/api/tasks/${taskId}/status`).set(as('coordinator')).send({ status: 'in_progress' })).status).toBe(400);
  });

  it('reassigns and deletes only through a manager', async () => {
    const nadia = (await request(app).get('/api/users').set(as('founder'))).body.find((u: { username: string }) => u.username === 'nadia');
    expect((await request(app).patch(`/api/tasks/${taskId}`).set(as('field')).send({ assigned_to: nadia.id })).status).toBe(403);
    const moved = await request(app).patch(`/api/tasks/${taskId}`).set(as('founder')).send({ assigned_to: nadia.id });
    expect(moved.body.assignee_name).toBe('Nadia Shah');
    expect((await request(app).get(`/api/tasks/${taskId}`).set(as('field'))).status).toBe(404);
    expect((await request(app).delete(`/api/tasks/${taskId}`).set(as('nadia'))).status).toBe(403);
    expect((await request(app).delete(`/api/tasks/${taskId}`).set(as('founder'))).status).toBe(200);
  });
});

describe('personal to-do list', () => {
  it('is private to its owner', async () => {
    const c = await request(app).post('/api/todos').set(as('field')).send({ title: 'Charge radio', priority: 'high', due_at: '2030-01-01' });
    expect(c.status).toBe(201);
    expect((await request(app).post('/api/todos').set(as('field')).send({ title: '' })).status).toBe(400);
    expect((await request(app).patch(`/api/todos/${c.body.id}`).set(as('coordinator')).send({ done: true })).status).toBe(404);
    expect((await request(app).get('/api/todos').set(as('coordinator'))).body).toHaveLength(0);
    const done = await request(app).patch(`/api/todos/${c.body.id}`).set(as('field')).send({ done: true });
    expect(done.body).toMatchObject({ done: true });
    expect(done.body.completed_at).toBeTruthy();
    expect((await request(app).get('/api/workspace/summary').set(as('field'))).body.todos).toMatchObject({ open: 0, done: 1 });
    expect((await request(app).delete(`/api/todos/${c.body.id}`).set(as('field'))).status).toBe(200);
  });
});

describe('chat', () => {
  it('delivers messages, counts unread and marks them read', async () => {
    expect((await request(app).post('/api/messages/with/u-field').set(as('field')).send({ body: 'me' })).status).toBe(400);
    expect((await request(app).post('/api/messages/with/u-field').set(as('coordinator')).send({ body: '  ' })).status).toBe(400);
    const sent = await request(app).post('/api/messages/with/u-field').set(as('coordinator')).send({ body: 'Can you reach Malir by 3pm?' });
    expect(sent.status).toBe(201);
    const convs = await request(app).get('/api/messages/conversations').set(as('field'));
    const withAyesha = convs.body.find((c: { id: string }) => c.id === 'u-coordinator');
    expect(withAyesha).toMatchObject({ unread: 1, last_body: 'Can you reach Malir by 3pm?' });
    expect((await request(app).get('/api/messages/unread').set(as('field'))).body.unread).toBe(1);
    // A third person cannot read the conversation.
    expect((await request(app).get('/api/messages/with/u-field').set(as('auditor'))).body.messages).toHaveLength(0);
    expect((await request(app).post('/api/messages/with/u-coordinator/read').set(as('field'))).body).toMatchObject({ marked: 1, unread: 0 });
    const history = await request(app).get('/api/messages/with/u-coordinator').set(as('field'));
    expect(history.body.messages[0].read_at).toBeTruthy();
  });

  it('pushes new messages to the recipient in real time', async () => {
    const server: Server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const port = (server.address() as AddressInfo).port;
    const ctrl = new AbortController();
    try {
      const stream = await fetch(`http://127.0.0.1:${port}/api/events`, { headers: as('field'), signal: ctrl.signal });
      expect(stream.headers.get('content-type')).toContain('text/event-stream');
      const reader = stream.body!.getReader();
      const decoder = new TextDecoder();
      let text = '';
      const until = async (needle: string) => {
        while (!text.includes(needle)) text += decoder.decode((await reader.read()).value);
      };
      await until('event: ready');
      expect((await request(app).get('/api/users').set(as('coordinator'))).body.find((u: { id: string }) => u.id === 'u-field').online).toBe(true);
      await request(app).post('/api/messages/with/u-field').set(as('coordinator')).send({ body: 'Live ping' });
      await until('Live ping');
      expect(text).toContain('event: message');
    } finally {
      ctrl.abort();
      server.close();
    }
  });
});

describe('polling fallback (serverless hosting)', () => {
  it('marks the caller online and returns unread counts', async () => {
    const r = await request(app).post('/api/workspace/heartbeat').set(as('auditor'));
    expect(r.status).toBe(200);
    expect(r.body.online).toContain('u-auditor');
    expect(typeof r.body.unread_messages).toBe('number');
    expect((await request(app).post('/api/workspace/heartbeat')).status).toBe(401);
  });
});

describe('AI email agent', () => {
  it('returns a live draft written for the signed-in sender', async () => {
    const res = await request(app)
      .post('/api/email/generate')
      .set(as('founder'))
      .send({ recipient: 'Edhi Foundation', purpose: 'Request a call about a cooling pilot', tone: 'formal', length: 'short' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ subject: 'Pilot call', model_name: 'gemini:test' });
    expect(agentCalls.at(-1)).toMatchObject({ sender_name: 'Sara Iqbal', sender_role: 'Founder', recipient: 'Edhi Foundation' });
    expect((await request(app).post('/api/email/generate').set(as('founder')).send({ recipient: 'X', purpose: 'hi' })).status).toBe(400);
  });

  it('shows a clear error instead of a fake draft when AI is not set up', async () => {
    agentMode = 'unconfigured';
    const res = await request(app).post('/api/email/generate').set(as('founder')).send({ recipient: 'Edhi Foundation', purpose: 'Request a call' });
    agentMode = 'ok';
    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/GEMINI_API_KEY/);
    expect(res.body.body).toBeUndefined();
  });

  it('saves, edits and deletes drafts privately', async () => {
    const saved = await request(app)
      .post('/api/email/drafts')
      .set(as('founder'))
      .send({ recipient: 'Edhi Foundation', subject: 'Pilot call', body: 'Dear team', model_name: 'gemini:test' });
    expect(saved.status).toBe(201);
    expect((await request(app).get('/api/email/drafts').set(as('coordinator'))).body).toHaveLength(0);
    expect((await request(app).patch(`/api/email/drafts/${saved.body.id}`).set(as('coordinator')).send({ body: 'x' })).status).toBe(404);
    const edited = await request(app).patch(`/api/email/drafts/${saved.body.id}`).set(as('founder')).send({ body: 'Dear Edhi team, edited.' });
    expect(edited.body.body).toBe('Dear Edhi team, edited.');
    expect((await request(app).delete(`/api/email/drafts/${saved.body.id}`).set(as('founder'))).status).toBe(200);
    expect((await request(app).get('/api/email/drafts').set(as('founder'))).body).toHaveLength(0);
  });
});

describe('deactivated accounts', () => {
  it('signs the person out and blocks sign-in', async () => {
    const nadia = (await request(app).get('/api/users').set(as('founder'))).body.find((u: { username: string }) => u.username === 'nadia');
    expect((await request(app).patch('/api/users/u-founder/active').set(as('founder')).send({ active: false })).status).toBe(400);
    expect((await request(app).patch(`/api/users/${nadia.id}/active`).set(as('founder')).send({ active: false })).body.is_active).toBe(false);
    expect((await request(app).get('/api/auth/me').set(as('nadia'))).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ username: 'nadia', password: 'newpass123' })).status).toBe(403);
    expect((await request(app).get('/api/users').set(as('field'))).body.some((u: { id: string }) => u.id === nadia.id)).toBe(false);
    expect((await request(app).post(`/api/messages/with/${nadia.id}`).set(as('field')).send({ body: 'hi' })).status).toBe(409);
  });
});
