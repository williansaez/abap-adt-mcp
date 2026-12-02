/**
 * JSONL audit trail of every tool call: who asked what on which destination,
 * how long it took, and whether it was refused by policy. On by default in
 * ~/.abap-adt-mcp/audit.jsonl (the console reads it); MCP_AUDIT_FILE=<path>
 * moves it, MCP_AUDIT_FILE=off turns it off. Arguments are summarized
 * (secrets redacted, long values truncated) and the file rotates to .1 past
 * 10 MB, so it stays small and safe.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

export interface AuditRecord {
  ts: string;
  requestId: number;
  tool: string;
  destination?: string;
  durationMs: number;
  outcome: 'ok' | 'error' | 'denied' | 'unavailable';
  errorKind?: string;
  gate?: string;
  message?: string;
  args?: Record<string, unknown>;
  retried?: boolean;
}

const SECRET_KEYS = /pass(word)?|secret|token|authorization|cookie|lockhandle/i;
const MAX_VALUE = 200;
/** Arguments that carry source code, SQL or object content: only their size is logged. */
const CONTENT_KEYS = /^(source|code|sqlquery|content|newtext|oldtext|expectedtext|overrides|replacements|jsonset|jsonremove|body|text|condition|fields)$/i;

/** Compact, redacted view of the call arguments. */
function redactValue(v: unknown, redact: (s: string) => string, depth = 0): unknown {
  if (v === null || v === undefined) return v;
  if (typeof v === 'string') return redact(v);
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (depth > 3) return '[nested]';
  if (Array.isArray(v)) return v.slice(0, 20).map(x => redactValue(x, redact, depth + 1));
  if (typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = SECRET_KEYS.test(k) ? '[REDACTED]' : redactValue(x, redact, depth + 1);
    return out;
  }
  return String(v);
}

export function summarizeArgs(args: any, redact: (s: string) => string): Record<string, unknown> | undefined {
  if (!args || typeof args !== 'object') return undefined;
  const out: Record<string, unknown> = {};
  try {
    for (const [k, v] of Object.entries(args)) {
      if (SECRET_KEYS.test(k)) { out[k] = '[REDACTED]'; continue; }
      if (v === undefined) continue;
      if (CONTENT_KEYS.test(k) && v !== null && typeof v !== 'number' && typeof v !== 'boolean') {
        out[k] = `[${typeof v === 'string' ? 'text' : Array.isArray(v) ? 'array' : 'object'} ${typeof v === 'string' ? v.length : JSON.stringify(v).length} chars]`;
        continue;
      }
      if (typeof v === 'string') {
        out[k] = v.length > MAX_VALUE ? redact(v.slice(0, MAX_VALUE)) + `…[${v.length} chars]` : redact(v);
      } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
        out[k] = v;
      } else {
        const s = JSON.stringify(v);
        out[k] = s.length > MAX_VALUE ? `[${Array.isArray(v) ? 'array' : 'object'} ${s.length} chars]` : redactValue(v, redact);
      }
    }
  } catch {
    out._summary = '[unserializable arguments]';
  }
  return out;
}

/** The audit file: MCP_AUDIT_FILE, off for off/0/false/none, else ~/.abap-adt-mcp/audit.jsonl. */
export function auditFilePath(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): string | undefined {
  const v = env.MCP_AUDIT_FILE?.trim();
  if (v && /^(off|0|false|none)$/i.test(v)) return undefined;
  return v || path.join(home, '.abap-adt-mcp', 'audit.jsonl');
}

export const AUDIT_MAX_BYTES = 10 * 1024 * 1024;

/** Append one line, creating the folder; past maxBytes the file moves to <file>.1 first (one previous generation). Throws on failure. */
export function appendCapped(file: string, line: string, maxBytes: number = AUDIT_MAX_BYTES): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  try { if (fs.statSync(file).size > maxBytes) fs.renameSync(file, file + '.1'); } catch { /* not there yet */ }
  fs.appendFileSync(file, line, { mode: 0o600 });
}

export class AuditLog {
  private warned = false;
  private seq = 0;
  constructor(private file: string | undefined, private redact: (s: string) => string, private maxBytes = AUDIT_MAX_BYTES) {}

  get enabled(): boolean { return !!this.file; }
  nextId(): number { return ++this.seq; }

  /** Append one record; never throws, warns once on failure. */
  write(rec: Omit<AuditRecord, 'ts'>): void {
    if (!this.file) return;
    let line: string;
    try {
      line = JSON.stringify({ ts: new Date().toISOString(), ...rec }) + '\n';
    } catch {
      line = JSON.stringify({ ts: new Date().toISOString(), requestId: rec.requestId, tool: rec.tool, outcome: rec.outcome, note: 'record not serializable' }) + '\n';
    }
    try {
      appendCapped(this.file, line, this.maxBytes);
    } catch (e: any) {
      if (!this.warned) {
        this.warned = true;
        console.error(`[abap-adt-mcp] audit log ${this.file} not writable: ${e?.message || e}`);
      }
    }
  }
}
