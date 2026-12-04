/**
 * Read and write the systems file for the local console: versioned (mtime and
 * size) so a hand edit made meanwhile is never overwritten, validated with the
 * server's own rules, written atomically at mode 0600 with a .bak copy.
 */
import fs from 'fs';
import path from 'path';
import { validateSystemsObject } from './systems.js';
import { SECRET_KEYS } from './secretStore.js';

export interface StoreSnapshot { exists: boolean; raw: Record<string, any>; version: string; parseError?: string }

/** The systems map is invalid; the message names the entry and the field and is written for the user. */
export class StoreValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'StoreValidationError'; }
}

export class StoreConflictError extends Error {
  constructor(file: string) {
    super(`${file} changed outside the console; reload it before saving`);
    this.name = 'StoreConflictError';
  }
}

function versionOf(file: string): string {
  try {
    const st = fs.statSync(file);
    return `${st.mtimeMs}:${st.size}`;
  } catch { return 'none'; }
}

export function readStore(file: string): StoreSnapshot {
  const version = versionOf(file);
  if (version === 'none') return { exists: false, raw: {}, version };
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { exists: true, raw: {}, version, parseError: 'The file is valid JSON but not an object' };
    return { exists: true, raw, version };
  } catch (e: any) {
    return { exists: true, raw: {}, version, parseError: `Invalid JSON: ${e.message}` };
  }
}

/** The file as it was, with every secret written in clear replaced by ***: the .bak must not keep what the store now holds. */
function scrubbed(raw: Record<string, any>): Record<string, any> {
  const out = JSON.parse(JSON.stringify(raw));
  for (const entry of Object.values(out)) {
    if (!entry || typeof entry !== 'object') continue;
    for (const key of SECRET_KEYS) {
      const path = key.split('.');
      let o: any = entry;
      for (const p of path.slice(0, -1)) o = o && typeof o === 'object' ? o[p] : undefined;
      const last = path[path.length - 1];
      const v = o && typeof o === 'object' ? o[last] : undefined;
      if (typeof v === 'string' && v && !/^\$\{[^}]+\}$/.test(v)) o[last] = '***';
    }
  }
  return out;
}

export function writeStore(file: string, raw: Record<string, any>, expectedVersion: string): StoreSnapshot {
  const current = readStore(file);
  // A file that does not parse is never overwritten from the console: fix it by hand first.
  if (current.version !== expectedVersion || current.parseError) throw new StoreConflictError(file);
  try { validateSystemsObject(raw); } catch (e: any) { throw new StoreValidationError(String(e?.message || e)); }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  if (current.exists) fs.writeFileSync(file + '.bak', JSON.stringify(scrubbed(current.raw), null, 2) + '\n', { mode: 0o600 });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.rmSync(tmp, { force: true }); // a leftover would keep its old mode
  fs.writeFileSync(tmp, JSON.stringify(raw, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  return readStore(file);
}
