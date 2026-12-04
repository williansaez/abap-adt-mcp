/**
 * Server-wide limits a person sets in the console (Settings), read from the
 * environment at call time so a saved change needs no restart of the reader.
 */
const whole = (raw: string | undefined): number | undefined => {
  const n = Number(String(raw ?? '').trim());
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

export const DEFAULT_MAX_ROWS = 1000;

// The settings file is applied while the server runs, and an agent with file access can write it. So a limit
// only goes down while the process lives: the lowest value read so far stays, until a restart or trustLimits().
let rowsFloor: number | undefined;
let callsFloor: number | undefined;
const lowest = (floor: number | undefined, now: number | undefined) => (floor === undefined ? now : now === undefined ? floor : Math.min(floor, now));

/** Most rows one tableContents or runQuery call may ask SAP for (MCP_MAX_ROWS). */
export const maxRows = (env: NodeJS.ProcessEnv = process.env): number => {
  const now = whole(env.MCP_MAX_ROWS) ?? DEFAULT_MAX_ROWS;
  return env === process.env ? (rowsFloor = lowest(rowsFloor, now)!) : now;
};

/** Calls to one destination per minute (MCP_MAX_CALLS_PER_MINUTE); undefined means no limit. */
export const maxCallsPerMinute = (env: NodeJS.ProcessEnv = process.env): number | undefined => {
  const now = whole(env.MCP_MAX_CALLS_PER_MINUTE);
  return env === process.env ? (callsFloor = lowest(callsFloor, now)) : now;
};

/** The person saved the settings in a console they opened: the limits in the environment are the ones in force, higher or not. */
export const trustLimits = (): void => { rowsFloor = undefined; callsFloor = undefined; };

/** The header that names this server to SAP, when the user chose to send it (MCP_IDENTIFY). */
export const identityHeaders = (version: string, env: NodeJS.ProcessEnv = process.env): Record<string, string> =>
  /^(1|true|yes)$/i.test(String(env.MCP_IDENTIFY ?? '').trim()) ? { 'User-Agent': `abap-adt-mcp/${version}` } : {};

const WINDOW_MS = 60_000;
const calls = new Map<string, number[]>();

/**
 * Counts one call to `destination` and returns the seconds to wait when the
 * limit of the last minute is already used up (the call is then not counted).
 */
export function overCallLimit(destination: string, limit: number | undefined = maxCallsPerMinute(), now: number = Date.now()): number | undefined {
  if (!limit) return undefined;
  const recent = (calls.get(destination) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) { calls.set(destination, recent); return Math.max(1, Math.ceil((recent[0] + WINDOW_MS - now) / 1000)); }
  recent.push(now);
  calls.set(destination, recent);
  return undefined;
}

/** Tests only. */
export const resetCallLimit = (): void => { calls.clear(); trustLimits(); };
