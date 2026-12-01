/**
 * Read, filter, export and clear the server's JSONL logs for the console:
 * the audit trail (MCP_AUDIT_FILE) and the ADT HTTP trace (MCP_ADT_TRACE_FILE).
 * Both are opt-in; the console also looks for them in ~/.abap-adt-mcp. Large
 * files are read from the end only. The export is meant to be sent to someone
 * for help, so it keeps metadata only and hides SAP users and hosts.
 */
import fs from 'fs';
import path from 'path';
import { redactSecrets } from './redact.js';
import { auditFilePath } from './audit.js';

export type LogKind = 'audit' | 'trace';

export interface LogFilter {
  destination?: string;
  /** Substring of the tool name (audit) or of the URI (trace), case-insensitive. */
  tool?: string;
  /** Audit: outcome other than ok. Trace: HTTP status 400 or higher. */
  problems?: boolean;
  /** ISO timestamp; older entries are left out. */
  since?: string;
  limit?: number;
}

export interface LogPage {
  file: string;
  exists: boolean;
  sizeBytes: number;
  entries: any[];
  /** More entries matched than limit. */
  more: boolean;
  /** The file was larger than what was read; older entries were not looked at. */
  truncated: boolean;
  /** Lines that were not valid JSON. */
  skipped: number;
}

export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

export function logFiles(env: NodeJS.ProcessEnv, home: string): Record<LogKind, string> {
  const dir = path.join(home, '.abap-adt-mcp');
  return {
    // MCP_AUDIT_FILE=off means no audit file at all: an empty path reads as "no file".
    audit: auditFilePath(env, home) ?? '',
    trace: env.MCP_ADT_TRACE_FILE || path.join(dir, 'trace.jsonl'),
  };
}

function tail(file: string, size: number, maxBytes: number): { text: string; truncated: boolean } {
  if (size <= maxBytes) return { text: fs.readFileSync(file, 'utf8'), truncated: false };
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(maxBytes);
    fs.readSync(fd, buf, 0, maxBytes, size - maxBytes);
    const text = buf.toString('utf8');
    // The first line is cut in the middle: drop it.
    return { text: text.slice(text.indexOf('\n') + 1), truncated: true };
  } finally { fs.closeSync(fd); }
}

const isProblem = (e: any) => (e.outcome !== undefined ? e.outcome !== 'ok' : Number(e.status) >= 400);

export function readLog(file: string, filter: LogFilter, maxBytes = DEFAULT_MAX_BYTES): LogPage {
  let size: number;
  try { size = fs.statSync(file).size; } catch {
    return { file, exists: false, sizeBytes: 0, entries: [], more: false, truncated: false, skipped: 0 };
  }
  const { text, truncated } = tail(file, size, maxBytes);
  const limit = Math.max(1, Math.min(Number.isFinite(filter.limit) ? (filter.limit as number) : 500, 5000));
  const needle = filter.tool?.toLowerCase();
  const entries: any[] = [];
  let skipped = 0;
  let more = false;
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line) continue;
    let e: any;
    try { e = JSON.parse(line); } catch { skipped++; continue; }
    if (!e || typeof e !== 'object') { skipped++; continue; }
    if (filter.destination && e.destination !== filter.destination) continue;
    if (needle && !String(e.tool ?? e.uri ?? '').toLowerCase().includes(needle)) continue;
    if (filter.problems && !isProblem(e)) continue;
    if (filter.since && String(e.ts ?? '') < filter.since) continue;
    if (entries.length >= limit) { more = true; continue; }
    entries.push(e);
  }
  return { file, exists: true, sizeBytes: size, entries, more, truncated, skipped };
}

/** Hide SAP user names and host names in free text (error messages, URIs). */
export function anonymize(text: string): string {
  return redactSecrets(text)
    .replace(/(https?:\/\/)[^/:\s?#]+/gi, '$1<host>')
    .replace(/\b(sap-user|user)=([^&\s)'"]+)/gi, '$1=<user>')
    // SAP user ids are upper case: "User JDOE", "USER DEVELOPER" (not "user is").
    .replace(/\b(User|USER|user)\s+([A-Z0-9][A-Z0-9_.@-]{1,39})\b/g, '$1 <user>');
}

const stripQuery = (uri: string) => uri.replace(/[?#].*$/, '');

/** JSON lines with metadata only, for sending to someone who helps: no arguments, headers or bodies. */
export function exportLog(kind: LogKind, entries: any[]): string {
  const pick = (e: any): Record<string, unknown> => {
    const out: Record<string, unknown> = kind === 'audit'
      ? { ts: e.ts, destination: e.destination, tool: e.tool, outcome: e.outcome, durationMs: e.durationMs, errorKind: e.errorKind, gate: e.gate, message: e.message === undefined ? undefined : anonymize(String(e.message)) }
      : { ts: e.ts, destination: e.destination, method: e.method, uri: e.uri === undefined ? undefined : anonymize(stripQuery(String(e.uri))), status: e.status, durationMs: e.durationMs, error: e.error === undefined ? undefined : anonymize(String(e.error)) };
    for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
    return out;
  };
  return entries.map((e) => JSON.stringify(pick(e))).join('\n') + (entries.length ? '\n' : '');
}

/** Empty a log file in place (mode and owner stay). */
export function clearLog(file: string): void {
  if (fs.existsSync(file)) fs.truncateSync(file, 0);
}
