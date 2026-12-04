/**
 * "expect" of a systems.json entry: the system the address must lead to.
 *   "expect": { "sid": "DEV", "user": "DEVELOPER" }
 * After sign-in the server asks SAP who answered (the call Eclipse makes,
 * /sap/bc/adt/core/http/systeminformation) and refuses every tool when the
 * system ID, the client of the entry or the user is another one. Closed: an
 * answer that cannot be read counts as a mismatch.
 */
export interface ExpectConfig { sid?: string; user?: string }

export const SYSTEM_INFORMATION_PATH = '/sap/bc/adt/core/http/systeminformation';
export const SYSTEM_INFORMATION_ACCEPT = 'application/vnd.sap.adt.core.http.systeminformation.v1+json';

export function parseExpect(raw: any): ExpectConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const text = (v: any) => (v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim());
  const e: ExpectConfig = { sid: text(raw.sid), user: text(raw.user) };
  return e.sid || e.user ? e : undefined;
}

/** Why the system that answered is not the expected one, or undefined when it is. */
export function expectMismatch(expect: ExpectConfig, client: string | undefined, body: unknown): string | undefined {
  let info: any;
  try { info = typeof body === 'string' ? JSON.parse(body) : body; } catch { info = undefined; }
  if (!info || typeof info !== 'object') return 'the system did not say which system it is (no readable system information)';
  const same = (a: unknown, b: unknown) => String(a ?? '').trim().toUpperCase() === String(b ?? '').trim().toUpperCase();
  if (expect.sid && !same(expect.sid, info.systemID)) return `system ID is ${info.systemID ?? 'unknown'}, expected ${expect.sid}`;
  if (client && !same(client, info.client)) return `client is ${info.client ?? 'unknown'}, expected ${client}`;
  if (expect.user && !same(expect.user, info.userName)) return `user is ${info.userName ?? 'unknown'}, expected ${expect.user}`;
  return undefined;
}
