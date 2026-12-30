/**
 * A running server takes a tighter policy from the systems file at once and a looser one never.
 *
 * The file is applied while the server runs, and anything that can write files as the user
 * (an agent with file access) could otherwise remove readOnly or widen allowedPackages on the
 * destination it is working with. So the policy each destination had when the process started
 * is a floor: a reload may add restrictions, and what it would remove stays until the process
 * restarts or the user saves in a console they opened themselves (`trusted`).
 *
 * The floor belongs to the process, not to one server object: the application creates a server
 * per connected host, and a new connection must not start from the widened file.
 */
import type { SystemPolicy } from './policy.js';

type Entry = { name: string; url: string; client?: string; policy?: SystemPolicy; expect?: { sid?: string; user?: string } };

const LISTS_DENIED = ['deniedTools', 'deniedTables'] as const;
const LISTS_ALLOWED = ['allowedPackages', 'allowedTransports', 'allowedExportPackages', 'allowedTables'] as const;
const OPENERS = ['allowDataPreview', 'allowFreeSql'] as const;

let byName: Map<string, SystemPolicy> | undefined;
let byAddress = new Map<string, SystemPolicy>();
let addressOf = new Map<string, string>();
let held = new Map<string, string[]>();
let expects = new Map<string, { sid?: string; user?: string }>();

/** The origin of an address in one spelling: `https://host.` (the root dot of DNS) is the same system as `https://host`. */
export function originKey(url: unknown): string | undefined {
  try { const u = new URL(String(url)); u.hostname = u.hostname.replace(/\.+$/, ''); return u.origin.toLowerCase(); } catch { return undefined; }
}
const address = (e: Entry) => `${originKey(e.url) ?? e.url.toLowerCase()}|${e.client ?? ''}`;
/** Without a client SAP picks its default one, so such an entry may be any client of that address. */
const maybeSame = (a: string, b: string) => {
  const [ao, ac] = a.split('|'), [bo, bc] = b.split('|');
  return a !== b && ao === bo && (!ac || !bc);
};

/** `next` with every restriction of `floor` kept, and the names of the fields where `next` asked for less. */
export function tighter(floor: SystemPolicy, next: SystemPolicy): { policy: SystemPolicy; held: string[] } {
  const policy: SystemPolicy = { ...next };
  const kept: string[] = [];
  if (floor.readOnly && !next.readOnly) { policy.readOnly = true; kept.push('readOnly'); }
  for (const k of OPENERS) if (next[k] && !floor[k]) { policy[k] = floor[k]; kept.push(k); }
  for (const k of LISTS_DENIED) {
    const missing = (floor[k] ?? []).filter((x) => !(next[k] ?? []).includes(x));
    if (missing.length) { policy[k] = [...(next[k] ?? []), ...missing]; kept.push(k); }
  }
  for (const k of LISTS_ALLOWED) {
    // shortcut: a new list that is not a plain subset keeps the old list whole (patterns are not intersected), upgrade if partial narrowing must apply at once
    // An empty list is no list, on either side.
    if (floor[k]?.length && (!next[k]?.length || next[k]!.some((x) => !floor[k]!.includes(x)))) { policy[k] = floor[k]; kept.push(k); }
  }
  return { policy, held: kept };
}

/**
 * The systems to run with. The first call of the process, and a `trusted` one, take the file as it is.
 * Any other call keeps the restrictions already in force; a destination under a new name at a known
 * address and client inherits them, so an alias does not open what the original closes.
 */
export function holdPolicies<T extends Entry>(systems: Map<string, T>, trusted = false): Map<string, T> {
  const first = !byName;
  if (first || trusted) { byName = new Map(); byAddress = new Map(); addressOf = new Map(); expects = new Map(); }
  const known = [...byAddress];
  held = new Map();
  for (const sys of systems.values()) {
    // Both floors apply: a known name pointed at another known address takes that address's restrictions too.
    const floors = first || trusted ? [] : [
      byName!.get(sys.name), byAddress.get(address(sys)),
      // Only for an entry that is new or moved: two entries that always stood side by side keep their own policies.
      ...(addressOf.get(sys.name) === address(sys) ? [] : known.filter(([a]) => maybeSame(a, address(sys))).map(([, p]) => p)),
    ].filter((f): f is SystemPolicy => !!f);
    const floor = floors[0];
    for (const f of floors) {
      const t = tighter(f, sys.policy ?? {});
      if (t.held.length) { sys.policy = t.policy; held.set(sys.name, [...new Set([...(held.get(sys.name) ?? []), ...t.held])]); }
    }
    // `expect` is a restriction too: the file cannot drop or change it under a running server.
    const expected = first || trusted ? undefined : expects.get(sys.name);
    if (expected && JSON.stringify(sys.expect ?? null) !== JSON.stringify(expected)) { sys.expect = expected; held.set(sys.name, [...(held.get(sys.name) ?? []), 'expect']); }
    if (sys.expect) expects.set(sys.name, sys.expect);
    const now = sys.policy ?? {};
    byName!.set(sys.name, now);
    addressOf.set(sys.name, address(sys));
    const shared = byAddress.get(address(sys));
    byAddress.set(address(sys), shared && !floor ? tighter(shared, now).policy : now);
  }
  return systems;
}

/** Policy fields of a destination where the file asks for less than what is in force. */
export const policyHeld = (name: string): string[] => held.get(name) ?? [];

/** Tests only: forget the floor, as a new process would. */
export function resetPolicyFloor(): void { byName = undefined; byAddress = new Map(); addressOf = new Map(); held = new Map(); expects = new Map(); }
