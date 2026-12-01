/**
 * Local console: a small HTTP server on 127.0.0.1 that serves one page and a
 * JSON API over the systems file. Every /api call needs the per-start token in
 * X-Console-Token, and a Host other than this loopback port is refused (DNS
 * rebinding). Only SSO entries are created or edited here; policy fields are
 * read-only when the console was opened by the agent (openConsole).
 */
import crypto from 'crypto';
import http from 'http';
import { isDeepStrictEqual } from 'util';
import { readStore, writeStore, StoreConflictError, StoreSnapshot } from '../lib/systemsStore.js';
import { configSource, toSystemConfig } from '../lib/systems.js';
import { probe } from '../lib/selfCheck.js';
import { PAGE_HTML } from './page.js';

export interface ConsoleOptions {
  systemsFile: string;
  policyEditable: boolean;
  env?: NodeJS.ProcessEnv;
  probeFn?: typeof probe;
}

export interface ConsoleHandle { url: string; port: number; token: string; close(): Promise<void> }

const NAME_RE = /^[A-Za-z0-9_.-]{1,40}$/;
const MAX_BODY = 64 * 1024;
const SECRET_KEYS = ['password', 'gitPassword'];

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const isSso = (entry: any) => (entry?.authType === undefined && entry?.auth === undefined)
  || ['sso', 'browser'].includes(String(entry?.authType ?? entry?.auth).toLowerCase());

function mask(entry: any): any {
  if (!entry || typeof entry !== 'object') return entry;
  const out: any = { ...entry };
  for (const k of SECRET_KEYS) if (typeof out[k] === 'string' && out[k]) out[k] = '***';
  if (out.oauth?.clientSecret) out.oauth = { ...out.oauth, clientSecret: '***' };
  return out;
}

/** Keys that loosen or tighten what the agent may do (policy, toolsets, TLS checks): never changed from an agent-opened console. */
function protectedView(entry: any): Record<string, unknown> {
  const view: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(entry || {})) {
    if (['policy', 'toolsets', 'disabledToolsets', 'insecureTls', 'tls'].includes(k) || k.startsWith('allow')) view[k] = v;
  }
  return view;
}
const isProtected = (entry: any) => Object.keys(protectedView(entry)).length > 0;
const originOf = (url: unknown) => { try { return new URL(String(url)).origin; } catch { return undefined; } };

function readBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, 'Request body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve({});
      try { resolve(JSON.parse(text)); } catch { reject(new HttpError(400, 'Body is not valid JSON')); }
    });
    req.on('error', reject);
  });
}

export function startConsole(opts: ConsoleOptions): Promise<ConsoleHandle> {
  const env = opts.env ?? process.env;
  const probeFn = opts.probeFn ?? probe;
  const token = crypto.randomBytes(24).toString('base64url');
  const tokenBuf = Buffer.from(token);
  const file = opts.systemsFile;
  let port = 0;

  const state = (snap: StoreSnapshot = readStore(file)) => ({
    file,
    source: configSource(env),
    exists: snap.exists,
    version: snap.version,
    ...(snap.parseError ? { parseError: snap.parseError } : {}),
    policyEditable: opts.policyEditable,
    systems: Object.entries(snap.raw)
      .filter(([name]) => !name.startsWith('_'))
      .map(([name, entry]) => ({ name, editable: isSso(entry), entry: mask(entry) })),
  });

  const ensureWritable = () => {
    if (configSource(env) === 'env') throw new HttpError(423, 'The running configuration comes from environment variables (SAP_SYSTEMS or SAP_URL); the console only shows it.');
  };
  const byHand = () => new HttpError(403, `Edit this entry by hand in ${file} (docs/CONFIGURATION.md).`);

  async function put(name: string, body: any) {
    ensureWritable();
    if (!NAME_RE.test(name)) throw new HttpError(400, 'Name: letters, digits, "_", "." and "-", up to 40 characters');
    const entry = body?.entry;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new HttpError(400, 'Missing "entry"');
    if (!isSso(entry)) throw new HttpError(400, 'The console creates and edits SSO entries only; basic and OAuth entries are edited by hand (docs/CONFIGURATION.md).');
    const snap = readStore(file);
    const from = typeof body.renameFrom === 'string' && body.renameFrom !== name ? body.renameFrom : undefined;
    const currentName = from ?? name;
    const current = snap.raw[currentName];
    if (current !== undefined && !isSso(current)) throw byHand();
    if ((body.create || from) && snap.raw[name] !== undefined) throw new HttpError(409, `A system named "${name}" already exists`);
    if (from && current === undefined) throw new HttpError(404, `No system named "${from}"`);
    if (!opts.policyEditable) {
      const locked = 'Policy and TLS settings are read-only in a console opened by the agent. Open the console yourself (npx abap-adt-mcp ui) to change them.';
      if (!isDeepStrictEqual(protectedView(entry), protectedView(current))) throw new HttpError(403, locked);
      if (from && isProtected(current)) throw new HttpError(403, locked);
      // A second entry for the same system would bypass the restrictions of the first.
      const origin = originOf(entry.url);
      const shadowed = Object.entries(snap.raw).find(([k, v]) => k !== currentName && isProtected(v) && originOf((v as any)?.url) === origin);
      if (origin && shadowed) throw new HttpError(403, `${locked} "${shadowed[0]}" already points to this system with its own restrictions.`);
    }
    const next: any = { ...entry };
    for (const k of SECRET_KEYS) if (next[k] === '***') next[k] = current?.[k];
    const raw: Record<string, any> = {};
    for (const [k, v] of Object.entries(snap.raw)) {
      if (k === currentName) raw[name] = next;
      else raw[k] = next.default === true && v && typeof v === 'object' ? (({ default: _d, ...rest }) => rest)(v as any) : v;
    }
    if (current === undefined) raw[name] = next;
    return state(writeStore(file, raw, String(body.version)));
  }

  async function remove(name: string, version: string) {
    ensureWritable();
    const snap = readStore(file);
    if (snap.raw[name] === undefined) throw new HttpError(404, `No system named "${name}"`);
    if (!isSso(snap.raw[name])) throw byHand();
    if (!opts.policyEditable && isProtected(snap.raw[name])) {
      throw new HttpError(403, 'This system has policy or TLS settings; delete it from a console you open yourself (npx abap-adt-mcp ui).');
    }
    const { [name]: _gone, ...raw } = snap.raw;
    return state(writeStore(file, raw, version));
  }

  async function test(name: string) {
    const entry = readStore(file).raw[name];
    if (entry === undefined) throw new HttpError(404, `No system named "${name}"`);
    let cfg;
    try { cfg = toSystemConfig(name, entry); } catch (e: any) { return { level: 'fail', text: e.message }; }
    return probeFn(cfg);
  }

  async function route(req: http.IncomingMessage): Promise<unknown> {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const m = url.pathname.match(/^\/api\/systems\/([^/]+)(\/test)?$/);
    const name = m ? decodeURIComponent(m[1]) : '';
    if (url.pathname === '/api/state' && req.method === 'GET') return state();
    if (m && !m[2] && req.method === 'PUT') return put(name, await readBody(req));
    if (m && !m[2] && req.method === 'DELETE') return remove(name, url.searchParams.get('version') || '');
    if (m && m[2] && req.method === 'POST') return test(name);
    throw new HttpError(url.pathname.startsWith('/api/') ? 405 : 404, 'Not found');
  }

  const server = http.createServer(async (req, res) => {
    const send = (status: number, body: unknown, type = 'application/json; charset=utf-8') => {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'",
      });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    const host = String(req.headers.host || '');
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(421, { error: 'Wrong host' });
    if (!req.url?.startsWith('/api/')) {
      if (req.method === 'GET' && (req.url === '/' || req.url?.startsWith('/?'))) return send(200, PAGE_HTML, 'text/html; charset=utf-8');
      return send(404, { error: 'Not found' });
    }
    const given = Buffer.from(String(req.headers['x-console-token'] || ''));
    if (given.length !== tokenBuf.length || !crypto.timingSafeEqual(given, tokenBuf)) return send(401, { error: 'Missing or wrong console token' });
    try {
      send(200, await route(req));
    } catch (e: any) {
      if (e instanceof HttpError) return send(e.status, { error: e.message });
      if (e instanceof StoreConflictError) return send(409, { error: e.message });
      send(422, { error: String(e?.message || e) });
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      port = (server.address() as any).port;
      resolve({
        url: `http://127.0.0.1:${port}/#token=${token}`,
        port,
        token,
        close: () => new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
      });
    });
  });
}
