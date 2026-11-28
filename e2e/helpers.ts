import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

export const API = process.env.E2E_API_URL ?? 'http://127.0.0.1:4100';
export const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'crisisgrid-demo';

export interface Session {
  token: string;
  expires_at: string;
  user: { id: string; username: string; display_name: string; role: string; team: string | null };
}

export async function apiLogin(username: string, password = DEMO_PASSWORD): Promise<Session> {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
  if (!r.ok) throw new Error(`login ${username}: ${r.status}`);
  return (await r.json()) as Session;
}

export async function api<T = unknown>(s: Session, method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await r.json();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(json)}`);
  return json as T;
}

/** A unique, clearly test-only account (created through the real sign-up endpoint). */
export async function registerTestUser(label = 'qa'): Promise<Session & { password: string }> {
  const id = `${label}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const password = `E2e-${id}-1`;
  const r = await fetch(`${API}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ display_name: `QA ${id}`, username: id, email: `${id}@example.test`, password }),
  });
  if (!r.ok) throw new Error(`register: ${r.status} ${await r.text()}`);
  return { ...((await r.json()) as Session), password };
}

/** A browser context already signed in as this session, with the welcome tour marked as seen. */
export async function contextFor(browser: Browser, s: Session, opts: { mobile?: boolean } = {}): Promise<BrowserContext> {
  const ctx = await browser.newContext(
    opts.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1366, height: 860 } },
  );
  await ctx.addInitScript(([sess]) => {
    localStorage.setItem('cg_session_v2', JSON.stringify(sess));
    localStorage.setItem(`cg_tour_done_${sess.user.id}`, '1');
  }, [s] as const);
  return ctx;
}

/** Collects console errors and uncaught exceptions for the lifetime of a page. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    // Aborted requests from navigating away (e.g. the live event stream) are not app errors.
    if (/net::ERR_ABORTED|Failed to fetch.*events|The user aborted a request/i.test(text)) return;
    // Chrome logs every 4xx as a console error; tests that expect a 4xx (wrong password, duplicate
    // username) assert the on-screen message instead. Server errors (5xx) are still reported.
    if (/Failed to load resource: the server responded with a status of 4\d\d/.test(text)) return;
    errors.push(`console: ${text}`);
  });
  return errors;
}

/** True when the page is wider than the viewport (sideways scrolling on a phone). */
export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

export async function settle(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('main#main')).toBeVisible();
  // Wait for client data to land: no "Loading" spinners left.
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0, { timeout: 20_000 });
}
