/**
 * Real user journeys through the real UI, with two people signed in at once.
 * Each test creates its own uniquely named, clearly test-only records.
 */
import { expect, test, type Page } from '@playwright/test';
import { api, apiLogin, contextFor, registerTestUser, watchErrors, type Session } from './helpers';

test.describe.configure({ mode: 'serial' });

let coordinator: Session;
let founder: Session;
let member: Session & { password: string };

test.beforeAll(async () => {
  coordinator = await apiLogin('coordinator');
  founder = await apiLogin('founder');
  member = await registerTestUser('qaflow');
});

async function closeTourIfOpen(page: Page) {
  const tour = page.getByRole('dialog');
  if (await tour.isVisible().catch(() => false)) await page.keyboard.press('Escape');
}

test('sign-up: validates every field, rejects duplicates, then creates the account', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/signup');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter your full name.')).toBeVisible();
  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
  await expect(page.getByText('Use at least 8 characters.')).toBeVisible();

  const id = `qasu${Date.now().toString(36)}`;
  await page.getByLabel('Full name').fill('QA Sign Up');
  await page.getByLabel('Username', { exact: true }).fill(member.user.username); // already taken
  await page.getByLabel('Email').fill(`${id}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill('letters-and-1');
  await page.getByLabel('Confirm password').fill('different-1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('The passwords do not match.')).toBeVisible();

  await page.getByLabel('Confirm password').fill('letters-and-1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('That username is taken.').first()).toBeVisible();
  // The form keeps what was typed.
  await expect(page.getByLabel('Full name')).toHaveValue('QA Sign Up');

  await page.getByLabel('Username', { exact: true }).fill(id);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Account created')).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
  await expect(page.getByRole('dialog')).toContainText('Welcome to CrisisGrid');
  await page.keyboard.press('Escape');

  // Sign out, then back in with the email address.
  await page.getByRole('button', { name: /Account menu/ }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Username or email').fill(`${id}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill('wrong-password-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Wrong username or password.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill('letters-and-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  // The session survives a reload.
  await page.reload();
  await expect(page.getByRole('heading', { name: /QA/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('tasks: assign, live update, progress, review and completion across two users', async ({ browser }) => {
  const title = `QA task ${Date.now().toString(36)}`;
  const memberCtx = await contextFor(browser, member);
  const memberPage = await memberCtx.newPage();
  const memberErrors = watchErrors(memberPage);
  await memberPage.goto('/dashboard');
  await expect(memberPage.getByText('No open tasks assigned to you.')).toBeVisible();

  const coordCtx = await contextFor(browser, coordinator);
  const coord = await coordCtx.newPage();
  const coordErrors = watchErrors(coord);
  await coord.goto('/tasks');
  await coord.getByRole('button', { name: 'New task' }).click();
  const dialog = coord.getByRole('dialog', { name: 'New task' });
  await dialog.getByRole('button', { name: 'Create and assign' }).click();
  await expect(dialog.getByText('Give the task a title (at least 3 characters).')).toBeVisible();
  await expect(dialog.getByText('Choose who should do this.')).toBeVisible();

  await dialog.getByLabel('Title').fill(title);
  await dialog.getByLabel('Description').fill('Check the depot <script>alert(1)</script> & confirm.');
  await dialog.getByLabel('Assign to').selectOption({ label: `${member.user.display_name} — Team member` });
  await dialog.getByLabel('Priority').selectOption('high');
  // Rapid double click must create one task, not two.
  await dialog.getByRole('button', { name: 'Create and assign' }).dblclick();
  await expect(coord.getByText(/Task assigned to QA/)).toBeVisible();
  const created = (await api<Array<{ id: string; title: string }>>(coordinator, 'GET', `/api/tasks?scope=all&q=${encodeURIComponent(title)}`));
  expect(created).toHaveLength(1);

  // The assignee's dashboard updates without a reload.
  const myTasks = memberPage.getByRole('region', { name: 'My tasks' });
  await expect(myTasks.getByText(title)).toBeVisible({ timeout: 20_000 });
  await expect(memberPage.getByRole('region', { name: 'Recent activity' }).getByText(title)).toBeVisible();
  await myTasks.getByText(title).click();
  const task = memberPage.getByRole('dialog', { name: 'Task' });
  // Text, not HTML: the script tag is shown, never run.
  await expect(task.getByText('<script>alert(1)</script>', { exact: false })).toBeVisible();
  await expect(task.getByRole('button', { name: 'Mark completed' })).toHaveCount(0);
  await task.getByRole('button', { name: 'Start working' }).click();
  await expect(task.getByText('Marked as in progress.')).toBeVisible();
  await task.getByLabel('Note (optional)').fill('Depot reached, all fine.');
  await task.getByRole('button', { name: 'Send for review' }).click();
  await expect(task.getByText(/Sent for review/)).toBeVisible();

  // The person who set it completes it.
  await coord.goto(`/tasks?scope=all&status=&open=${created[0].id}`);
  const review = coord.getByRole('dialog', { name: 'Task' });
  await expect(review.getByText('Depot reached, all fine.')).toBeVisible();
  await review.getByRole('button', { name: 'Mark completed' }).click();
  await expect(review.getByText('Marked completed.')).toBeVisible();

  const detail = await api<{ status: string; progress: number; updates: Array<{ kind: string }> }>(coordinator, 'GET', `/api/tasks/${created[0].id}`);
  expect(detail).toMatchObject({ status: 'completed', progress: 100 });
  expect(detail.updates.map((u) => u.kind)).toEqual(['created', 'status', 'status', 'status']);
  const notes = await api<{ items: Array<{ title: string }> }>(member, 'GET', '/api/notifications');
  expect(notes.items.some((n) => n.title === `${title}: Completed`)).toBe(true);

  expect(memberErrors).toEqual([]);
  expect(coordErrors).toEqual([]);
  await memberCtx.close();
  await coordCtx.close();
});

test('to-do: add, survive reload, edit, complete and delete', async ({ browser }) => {
  const ctx = await contextFor(browser, member);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  const item = `QA todo ${Date.now().toString(36)}`;
  await page.goto('/todo');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByText('Write what you need to do.')).toBeVisible();
  await page.getByPlaceholder('What do you need to do?').first().fill(item);
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByText(item)).toBeVisible();
  await page.reload();
  await expect(page.getByText(item)).toBeVisible();

  await page.getByRole('button', { name: `Edit “${item}”` }).click();
  await page.getByPlaceholder('What do you need to do?').nth(1).fill(`${item} edited`);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(`${item} edited`)).toBeVisible();

  // The label flips to "not done" once ticked, so click and then look for the new label.
  await page.getByRole('checkbox', { name: `Mark “${item} edited” done` }).click();
  await expect(page.getByRole('checkbox', { name: `Mark “${item} edited” not done` })).toBeChecked();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: `Mark “${item} edited” not done` })).toBeChecked();

  await page.getByRole('button', { name: `Delete “${item} edited”` }).click();
  await expect(page.getByText(`${item} edited`)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(`${item} edited`)).toHaveCount(0);
  expect(errors).toEqual([]);
  await ctx.close();
});

test('chat: a message reaches the other person live, with an unread badge', async ({ browser }) => {
  const text = `QA hello ${Date.now().toString(36)}`;
  const coordCtx = await contextFor(browser, coordinator);
  const coord = await coordCtx.newPage();
  await coord.goto('/dashboard');

  const ctx = await contextFor(browser, member);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto(`/chat?with=${coordinator.user.id}`);
  const box = page.getByLabel('Message', { exact: true });
  await expect(box).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Send message' })).toBeDisabled();
  await box.fill(text);
  await box.press('Enter');
  await expect(page.getByRole('region', { name: 'Conversation' }).getByText(text)).toBeVisible();
  // ...and as the preview in the people list.
  await expect(page.getByRole('complementary', { name: 'Conversations' }).getByText(`You: ${text}`)).toBeVisible();

  // Coordinator sees the unread badge on Chat without reloading, then reads it.
  await expect(coord.getByRole('link', { name: /Chat.*unread/ })).toBeVisible({ timeout: 20_000 });
  await coord.goto(`/chat?with=${member.user.id}`);
  await expect(coord.getByRole('region', { name: 'Conversation' }).getByText(text)).toBeVisible();
  await expect(page.getByText('Seen')).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
  await ctx.close();
  await coordCtx.close();
});

test('profile: validates, saves and keeps changes after reload; wrong current password is refused', async ({ browser }) => {
  const ctx = await contextFor(browser, member);
  const page = await ctx.newPage();
  await page.goto('/profile');
  await page.getByLabel('Email').fill('not-an-email');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
  await page.getByLabel('Email').fill(`${member.user.username}@example.test`);
  await page.getByLabel('About you').fill('QA bio: speaks Urdu and Sindhi.');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText(/Profile saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('About you')).toHaveValue('QA bio: speaks Urdu and Sindhi.');

  await page.getByLabel('Current password').fill('definitely-wrong-1');
  await page.getByLabel('New password', { exact: true }).fill('another-pass-2');
  await page.getByLabel('Confirm new password').fill('another-pass-2');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Your current password is not right.')).toBeVisible();
  await ctx.close();
});

test('AI email agent: asks for the essentials before calling the model', async ({ browser }) => {
  const ctx = await contextFor(browser, member);
  const page = await ctx.newPage();
  await page.goto('/email');
  await page.getByRole('button', { name: 'Generate email' }).click();
  await expect(page.getByText('Who is this email to?')).toBeVisible();
  await expect(page.getByText(/Describe the purpose/)).toBeVisible();
  await expect(page.getByText('Your draft appears here')).toBeVisible();
  await ctx.close();
});

test('AI email agent: writes a live draft (needs a configured AI model)', async ({ browser }) => {
  test.skip(process.env.E2E_AI !== '1', 'Set E2E_AI=1 to spend one real AI call');
  const ctx = await contextFor(browser, member);
  const page = await ctx.newPage();
  await page.goto('/email');
  await page.getByLabel('Recipient').fill('Lyari Community Centre manager');
  await page.getByLabel('Purpose').fill('Thank them for opening the cooling centre and ask about evening hours');
  await page.getByRole('button', { name: 'Generate email' }).click();
  await expect(page.getByText(/Written by AI/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByLabel('Email')).not.toHaveValue('');
  await page.getByRole('button', { name: /Save draft/ }).click();
  await expect(page.getByText('Draft saved to your account.')).toBeVisible();
  await ctx.close();
});

test('people: the founder changes a role and the person is told; deactivation locks the account', async ({ browser }) => {
  const ctx = await contextFor(browser, founder);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto('/people');
  await page.getByLabel(`Role for ${member.user.display_name}`).selectOption('field_responder');
  await expect(page.getByText(`${member.user.display_name} is now Field responder. They have been notified.`)).toBeVisible();
  const notes = await api<{ items: Array<{ title: string }> }>(member, 'GET', '/api/notifications');
  expect(notes.items[0].title).toBe('Your role is now Field responder');

  // Clean up the test account: deactivate it (the app keeps accounts for the audit log).
  const card = page.locator('li').filter({ hasText: member.user.display_name });
  await card.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByText(`${member.user.display_name} was deactivated and signed out.`)).toBeVisible();
  const r = await fetch(`${process.env.E2E_API_URL ?? 'http://127.0.0.1:4100'}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: member.user.username, password: member.password }),
  });
  expect(r.status).toBe(403);
  expect(errors).toEqual([]);
  await ctx.close();
});

test('response: the coordinator runs the assessment and proposes a plan through the agents', async ({ browser }) => {
  const ctx = await contextFor(browser, coordinator);
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Indus right-bank flooding, Dadu/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Indus right-bank flooding, Dadu' })).toBeVisible();
  const assess = page.getByRole('button', { name: /Run assessment|Run again/ });
  await assess.click();
  await expect(page.getByText('Assessment complete.')).toBeVisible({ timeout: 80_000 });
  await expect(page.getByText(/districts? (uncovered|covered)|of \d+ districts/).first()).toBeVisible();
  const propose = page.getByRole('button', { name: /Propose plan|Propose a new plan/ });
  if (await propose.isVisible()) {
    await propose.click();
    await expect(page.getByText('Plan ready. Review it below.')).toBeVisible({ timeout: 80_000 });
  }
  expect(errors).toEqual([]);
  await ctx.close();
});
