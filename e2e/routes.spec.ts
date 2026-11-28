/**
 * Every page, for every role, on desktop and on a phone:
 * loads without console errors or crashes, shows its heading, has no sideways scrolling,
 * and redirects roles that are not allowed.
 */
import { expect, test } from '@playwright/test';
import { apiLogin, contextFor, horizontalOverflow, registerTestUser, settle, watchErrors, type Session } from './helpers';

const PUBLIC = ['/login', '/signup', '/about', '/contact', '/privacy', '/terms'];
const COMMON = ['/dashboard', '/tasks', '/todo', '/chat', '/people', '/email', '/profile'];
const ROLE_PAGES: Record<string, string[]> = {
  coordinator: ['/'],
  auditor: ['/'],
  field: ['/field'],
  founder: ['/founder'],
  member: [],
};
// Pages a role must NOT be able to open (they are sent to their dashboard).
const FORBIDDEN: Record<string, string[]> = {
  member: ['/', '/field', '/founder'],
  field: ['/', '/founder'],
  founder: ['/', '/field'],
  auditor: ['/field', '/founder'],
  coordinator: ['/field', '/founder'],
};

const sessions: Record<string, Session> = {};
test.beforeAll(async () => {
  for (const u of ['coordinator', 'field', 'founder', 'auditor']) sessions[u] = await apiLogin(u);
  sessions.member = await registerTestUser('qamember');
});

for (const mobile of [false, true]) {
  const label = mobile ? 'phone' : 'desktop';

  test(`public pages render cleanly (${label})`, async ({ browser }) => {
    const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true } : {});
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    for (const path of PUBLIC) {
      await page.goto(path);
      await settle(page);
      await expect(page.locator('h1').first(), path).toBeVisible();
      expect(await horizontalOverflow(page), `${path} sideways scroll`).toBeLessThanOrEqual(1);
    }
    expect(errors).toEqual([]);
    await ctx.close();
  });

  for (const role of Object.keys(ROLE_PAGES)) {
    test(`${role}: every allowed page renders cleanly (${label})`, async ({ browser }) => {
      const ctx = await contextFor(browser, sessions[role], { mobile });
      const page = await ctx.newPage();
      const errors = watchErrors(page);
      for (const path of [...COMMON, ...ROLE_PAGES[role]]) {
        await page.goto(path);
        await settle(page);
        await expect(page, `${role} stays on ${path}`).toHaveURL(new RegExp(`${path === '/' ? '/$' : path}`));
        await expect(page.locator('h1').first(), `${role} ${path} heading`).toBeVisible();
        await expect(page.getByText(/Something went wrong|Cannot load|Could not load/i), `${role} ${path} error banner`).toHaveCount(0);
        expect(await horizontalOverflow(page), `${role} ${path} sideways scroll`).toBeLessThanOrEqual(1);
      }
      expect(errors, `${role} console errors`).toEqual([]);
      await ctx.close();
    });
  }
}

for (const [role, paths] of Object.entries(FORBIDDEN)) {
  test(`${role} is redirected away from pages for other roles`, async ({ browser }) => {
    const ctx = await contextFor(browser, sessions[role]);
    const page = await ctx.newPage();
    for (const path of paths) {
      await page.goto(path);
      await expect(page, `${role} -> ${path}`).toHaveURL(/\/dashboard$/);
    }
    await ctx.close();
  });
}

test('signed-out visitors are sent to sign in', async ({ page }) => {
  for (const path of ['/dashboard', '/tasks', '/chat', '/']) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/login$/);
  }
});
