import fs from 'fs';
import os from 'os';
import path from 'path';
import { logFiles, readLog, exportLog, anonymize, clearLog } from '../logView';

function tmp(lines: unknown[]): string {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'adtlog-')), 'audit.jsonl');
  fs.writeFileSync(file, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n', { mode: 0o600 });
  return file;
}

const A = (over: Record<string, unknown>) => ({ ts: '2026-12-01T10:00:00.000Z', requestId: 1, tool: 'getObjectSource', destination: 'DEV', durationMs: 12, outcome: 'ok', args: { objectSourceUrl: '/sap/bc/adt/x' }, ...over });

describe('logFiles', () => {
  it('MCP_AUDIT_FILE=off leaves no audit path, so the console reads no file', () => {
    expect(logFiles({ MCP_AUDIT_FILE: 'off' }, '/h').audit).toBe('');
  });

  it('uses the variables when set, ~/.abap-adt-mcp otherwise', () => {
    expect(logFiles({ MCP_AUDIT_FILE: '/a.jsonl', MCP_ADT_TRACE_FILE: '/t.jsonl' }, '/h')).toEqual({ audit: '/a.jsonl', trace: '/t.jsonl' });
    expect(logFiles({}, '/h')).toEqual({ audit: path.join('/h', '.abap-adt-mcp', 'audit.jsonl'), trace: path.join('/h', '.abap-adt-mcp', 'trace.jsonl') });
  });
});

describe('readLog', () => {
  const file = tmp([
    A({ ts: '2026-12-01T10:00:00.000Z', tool: 'getObjectSource' }),
    'not json',
    A({ ts: '2026-12-01T11:00:00.000Z', tool: 'setObjectSource', destination: 'QAS', outcome: 'error', message: 'boom' }),
    A({ ts: '2026-12-01T12:00:00.000Z', tool: 'runQuery', outcome: 'denied' }),
  ]);

  it('returns newest first and skips broken lines', () => {
    const r = readLog(file, {});
    expect(r.exists).toBe(true);
    expect(r.entries.map((e: any) => e.tool)).toEqual(['runQuery', 'setObjectSource', 'getObjectSource']);
    expect(r.skipped).toBe(1);
  });

  it('filters by destination, tool, problems only and date', () => {
    expect(readLog(file, { destination: 'QAS' }).entries).toHaveLength(1);
    expect(readLog(file, { tool: 'run' }).entries.map((e: any) => e.tool)).toEqual(['runQuery']);
    expect(readLog(file, { problems: true }).entries.map((e: any) => e.outcome)).toEqual(['denied', 'error']);
    expect(readLog(file, { since: '2026-12-01T10:30:00.000Z' }).entries).toHaveLength(2);
  });

  it('caps the number of entries', () => {
    const r = readLog(file, { limit: 1 });
    expect(r.entries).toHaveLength(1);
    expect(r.more).toBe(true);
  });

  it('reads only the end of a large file', () => {
    const big = tmp(Array.from({ length: 2000 }, (_, i) => A({ requestId: i, ts: new Date(Date.UTC(2026, 11, 1, 0, 0, i)).toISOString() })));
    const r = readLog(big, { limit: 5000 }, 20_000);
    expect(r.truncated).toBe(true);
    expect(r.entries[0].requestId).toBe(1999);
    expect(r.entries.length).toBeLessThan(2000);
  });

  it('a missing file is empty, not an error', () => {
    expect(readLog('/nonexistent/audit.jsonl', {})).toMatchObject({ exists: false, entries: [] });
  });
});

describe('anonymize', () => {
  it('hides SAP users and hosts', () => {
    const out = anonymize('User DEVELOPER is locked at https://s4d.customer.example:44300/sap/bc/adt (sap-user=JDOE)');
    expect(out).not.toMatch(/DEVELOPER|JDOE|customer\.example/);
    expect(out).toContain('<user>');
    expect(out).toContain('https://<host>:44300/sap/bc/adt');
  });
});

describe('exportLog', () => {
  it('audit export keeps metadata only', () => {
    const text = exportLog('audit', [A({ outcome: 'error', errorKind: 'auth', message: 'User JDOE not authorized on https://h.example' })]);
    const line = JSON.parse(text.trim());
    expect(Object.keys(line).sort()).toEqual(['destination', 'durationMs', 'errorKind', 'message', 'outcome', 'tool', 'ts']);
    expect(line.message).not.toMatch(/JDOE|h\.example/);
  });

  it('trace export drops headers and query strings', () => {
    const text = exportLog('trace', [{ ts: 't', destination: 'DEV', method: 'GET', uri: 'https://h.example:44300/sap/bc/adt/programs/programs/zx?sap-client=100&user=JDOE', status: 500, durationMs: 3, requestHeaders: { a: 1 }, error: 'User JDOE failed' }]);
    const line = JSON.parse(text.trim());
    expect(line).toEqual({ ts: 't', destination: 'DEV', method: 'GET', uri: 'https://<host>:44300/sap/bc/adt/programs/programs/zx', status: 500, durationMs: 3, error: 'User <user> failed' });
  });
});

describe('clearLog', () => {
  it('empties the file and keeps its mode', () => {
    const file = tmp([A({})]);
    clearLog(file);
    expect(fs.readFileSync(file, 'utf8')).toBe('');
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });
});
