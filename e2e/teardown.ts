import { api, apiLogin } from './helpers';

/**
 * Deactivate every account the browser tests created (accounts are never deleted, for the audit log).
 * Only touches addresses in the reserved example.test domain that registerTestUser and the sign-up test use.
 */
export default async function teardown() {
  const founder = await apiLogin('founder');
  const users = await api<Array<{ id: string; username: string; email: string | null; is_active: boolean }>>(founder, 'GET', '/api/users');
  const leftovers = users.filter((u) => u.is_active && u.username.startsWith('qa') && u.email?.endsWith('@example.test'));
  for (const u of leftovers) await api(founder, 'PATCH', `/api/users/${u.id}/active`, { active: false });
  if (leftovers.length) console.log(`Deactivated ${leftovers.length} browser-test account(s).`);
}
