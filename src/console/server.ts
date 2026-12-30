/**
 * Local console: a small HTTP server on 127.0.0.1 that serves one page and a
 * JSON API over the systems file. Every /api call needs the per-start token in
 * X-Console-Token, and a Host other than this loopback port is refused (DNS
 * rebinding). Only SSO entries are created or edited here; policy fields are
 * read-only when the console was opened by the agent (openConsole).
 */
import { APP_ICON_SVG } from '../lib/appIcon.js';
import { AUTHOR_PHOTO_JPEG_BASE64 } from '../lib/authorPhoto.js';
import { defaultIcon } from '../lib/shortcuts.js';
import { autostartState, setAutostart, AutostartState } from '../lib/autostart.js';
import { hostStates, setHost, HostState, HostId } from '../lib/hosts.js';
import fs from 'fs';
import crypto from 'crypto';
import http from 'http';
import { isDeepStrictEqual } from 'util';
import { readStore, writeStore, StoreConflictError, StoreValidationError, StoreSnapshot } from '../lib/systemsStore.js';
import { configSource, toSystemConfig } from '../lib/systems.js';
import { probe } from '../lib/selfCheck.js';
import { loginProfileDir } from '../lib/browserLogin.js';
import { openFolder } from '../lib/openBrowser.js';
import { readLiveLock } from '../lib/consoleLock.js';
import { originKey } from '../lib/policyFloor.js';
import { REPO, newer, latestVersion as githubLatest } from '../lib/selfUpdate.js';
import { PAGE_HTML } from './page.js';
import { FIELDS, PROTECTED_FIELDS, SECRET_FIELDS, getField, isEnvRef, isKeychainRef, isSecretRef } from './schema.js';
import { MAX_SECRET_BYTES, newSecretName, secretNameFits, secretStore, SecretStore } from '../lib/secretStore.js';
import { landscapeFiles, proposeEntries, readSapLogon } from '../lib/sapLogon.js';
import os from 'os';
import path from 'path';
import { clearLog, exportLog, logFiles, LogFilter, LogKind, readLog } from '../lib/logView.js';
import { setTraceSwitch, traceState } from '../lib/adtTrace.js';
import { loadCa } from '../lib/capture/ca.js';
import { loadPemMaterial } from '../lib/tls.js';
import { CaptureHandle, clearCaptures, isSapHost, listCaptures, readCapture, startCapture } from '../lib/capture/proxy.js';
import { openEclipse } from '../lib/capture/eclipse.js';
import { readSettings, settableToolsets, settingsState, SettingsValidationError, writeSettings } from '../lib/settings.js';
import { TOOLSETS } from '../toolManifest.js';


export interface ConsoleOptions {
  systemsFile: string;
  policyEditable: boolean;
  env?: NodeJS.ProcessEnv;
  probeFn?: typeof probe;
  /** SAP Logon landscapes to read; defaults to this platform's SAP GUI file. */
  sapLogonFiles?: string[];
  /** Audit and trace files; defaults to MCP_AUDIT_FILE / MCP_ADT_TRACE_FILE, else ~/.abap-adt-mcp. */
  logFiles?: Record<LogKind, string>;
  /** The secret store; null for none. Default: the one of this machine. */
  secrets?: SecretStore | null;
  /** Home directory for settings.json, the logs and the SAP Logon file; default: the user's. Tests and the demo pass a scratch folder. */
  home?: string;
  /** "Start with the computer"; the default reads and changes the real startup entry of `home`. */
  autostart?: { state: () => Promise<AutostartState>; set: (on: boolean) => Promise<AutostartState> };
  /** The tools connected to the application's MCP server; the default reads and changes their real configuration under `home`. */
  hosts?: { states: () => Promise<HostState[]>; set: (id: HostId, on: boolean) => Promise<HostState> };
  /** What the About screen says about the program: its version, the build of the standalone executable, and where that file is. */
  about?: { version: string; build?: string; program?: string };
  /** The version of the latest release, asked only when the user presses "Check for updates"; tests replace it. */
  latestVersion?: () => Promise<string>;
  /** Installs the latest release and restarts the console after the answer is sent; absent outside the standalone application. */
  update?: { install: () => Promise<void> };
  /** Shows a folder in the file manager; tests replace it. */
  openFolder?: (dir: string) => void;
  /** Takes the installed application off this computer (Windows); absent where there is nothing to uninstall. The caller ends the process. */
  uninstall?: () => Promise<void>;
  /** Fixed port (development preview); default: any free port. */
  port?: number;
  /** Port of the Eclipse capture proxy; tests pass 0 for any free port. */
  capturePort?: number;
  /** Starts Eclipse for the capture; tests replace it. */
  openEclipse?: typeof openEclipse;
  /** Called on every authenticated POST /api/alive (the page's heartbeat); `visible` is false while its window is hidden. */
  onAlive?: (visible: boolean) => void;
  /** Called after the user saved systems or settings in a console they opened themselves (never when policyEditable is false). */
  onSaved?: () => void;
  /** Called when the first-run setup (which tools use this application) is answered. */
  onSetupDone?: () => void;
}

export interface ConsoleHandle {
  url: string;
  port: number;
  token: string;
  /** A one-time link (expires after 60 s or first use) that redirects to the page with the token, for handing to a browser process whose arguments other users may see. */
  launchUrl(): string;
  close(): Promise<void>;
}

// No leading "_": the server reads such keys as comments and ignores them.
const NAME_RE = /^[A-Za-z0-9.-][A-Za-z0-9_.-]{0,39}$/;
const MAX_BODY = 64 * 1024;
const CAPTURE_PORT = 8877;
class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const setField = (obj: any, key: string, value: unknown) => {
  const parts = key.split('.');
  let o = obj;
  for (const p of parts.slice(0, -1)) o = o[p] && typeof o[p] === 'object' ? o[p] : (o[p] = {});
  o[parts[parts.length - 1]] = value;
};

/** Every string value of an entry with its dotted path (arrays are skipped: no field is a list of references). */
function stringLeaves(o: any, prefix = ''): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(o || {})) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.push([p, v]);
    else if (v && typeof v === 'object' && !Array.isArray(v)) out.push(...stringLeaves(v, p));
  }
  return out;
}

/** Inline secrets already in the file show as "***"; ${env:VAR} references are not secret and stay visible. */
function mask(entry: any): any {
  if (!entry || typeof entry !== 'object') return entry;
  const out: any = JSON.parse(JSON.stringify(entry));
  for (const k of SECRET_FIELDS) {
    const v = getField(out, k);
    if (typeof v === 'string' && v && !isSecretRef(v)) setField(out, k, '***');
  }
  return out;
}

/**
 * Fields an agent-opened console never changes: policy (what the agent may do),
 * TLS checks, and paths of programs or libraries this computer would run.
 * Unknown top-level keys are compared too, so nothing slips through untyped.
 */
function protectedView(entry: any): Record<string, unknown> {
  const view: Record<string, unknown> = {};
  for (const k of PROTECTED_FIELDS) { const v = getField(entry, k); if (v !== undefined) view[k] = v; }
  const known = new Set(FIELDS.map((f) => f.key.split('.')[0]));
  for (const [k, v] of Object.entries(entry || {})) if (!known.has(k) && k !== 'auth') view[k] = v;
  return view;
}
const isProtected = (entry: any) => PROTECTED_FIELDS.some((k) => getField(entry, k) !== undefined);
/** An entry of the systems map, never a property every object inherits (toString, constructor). */
const own = (raw: Record<string, any>, name: string) => (Object.prototype.hasOwnProperty.call(raw, name) ? raw[name] : undefined);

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
  const home = opts.home ?? os.homedir();
  const probeFn = opts.probeFn ?? probe;
  const token = crypto.randomBytes(24).toString('base64url');
  const tokenBuf = Buffer.from(token);
  const file = opts.systemsFile;
  let port = 0;
  const launches = new Map<string, number>();
  // Typed secrets go to the system's store, but only from a console the user opened.
  const secrets: SecretStore | undefined = opts.policyEditable ? (opts.secrets === undefined ? secretStore() : opts.secrets ?? undefined) : undefined;
  const launchUrl = () => {
    const code = crypto.randomBytes(18).toString('base64url');
    launches.set(code, Date.now() + 60_000);
    return `http://127.0.0.1:${port}/launch/${code}`;
  };

  // Where the browser sign-in of a system is kept, and whether there is one. Absent when the address is not a
  // plain one, or when SAP_BROWSER_PROFILE_DIR names a folder of the user's own: that one is not ours to clear.
  const loginOf = (entry: any): { loginDir?: string; loginSaved?: boolean } => {
    if (env.SAP_BROWSER_PROFILE_DIR) return {};
    try { const dir = loginProfileDir(String(entry?.url), home); return { loginDir: dir, loginSaved: fs.existsSync(dir) }; } catch { return {}; }
  };
  const loginDirOf = (name: string): string => {
    const entry = own(readStore(file).raw, name);
    if (entry === undefined) throw new HttpError(404, `No system named "${name}"`);
    const { loginDir } = loginOf(entry);
    if (!loginDir) throw new HttpError(409, 'This system has no sign-in folder of its own.');
    return loginDir;
  };

  const state = (snap: StoreSnapshot = readStore(file)) => ({
    file,
    source: configSource(env),
    exists: snap.exists,
    version: snap.version,
    ...(snap.parseError ? { parseError: snap.parseError } : {}),
    policyEditable: opts.policyEditable,
    developer: settingsState(env, home).find((s) => s.key === 'developer')?.value === true,
    keychain: secrets ? { available: true, label: secrets.label } : { available: false },
    systems: Object.entries(snap.raw)
      .filter(([name]) => !name.startsWith('_'))
      .map(([name, entry]) => ({ name, editable: true, entry: mask(entry), ...loginOf(entry) })),
  });

  const ensureWritable = () => {
    if (configSource(env) === 'env') throw new HttpError(423, 'The running configuration comes from environment variables (SAP_SYSTEMS or SAP_URL); the console only shows it.');
  };

  async function put(name: string, body: any) {
    ensureWritable();
    if (!NAME_RE.test(name)) throw new HttpError(400, 'Name: letters, digits, "_", "." and "-", up to 40 characters, not starting with "_"');
    const entry = body?.entry;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new HttpError(400, 'Missing "entry"');
    const snap = readStore(file);
    const from = typeof body.renameFrom === 'string' && body.renameFrom !== name ? body.renameFrom : undefined;
    const currentName = from ?? name;
    const current = own(snap.raw, currentName);
    if ((body.create || from) && own(snap.raw, name) !== undefined) throw new HttpError(409, `A system named "${name}" already exists`);
    if (from && current === undefined) throw new HttpError(404, `No system named "${from}"`);
    // Masked secrets are put back first, so an unchanged "***" is not a change.
    const next: any = JSON.parse(JSON.stringify(entry));
    // Secrets typed here are stored under a new name each time and only after every check; whatever this call
    // stored is taken back out if the call fails, and the old items are removed only after the file is written.
    const stored: string[] = [];
    const undo = () => { for (const n of stored) { try { secrets!.remove(n); } catch { /* best effort */ } } };
    const refName = (v: string) => v.slice('${keychain:'.length, -1);
    const refOf = (n: string) => '${keychain:' + n + '}';
    const readSecret = (item: string, k: string): string => {
      let value: string | undefined;
      try { value = secrets!.get(item); } catch (e: any) {
        console.error(`[abap-adt-mcp] console: could not read the ${secrets!.label}: ${e?.message || e}`);
        throw new HttpError(500, `The ${secrets!.label} could not be read. Check that it is unlocked.`);
      }
      if (value === undefined) throw new HttpError(400, `${k}: nothing is stored in the ${secrets!.label} under that name. Type the secret itself, and it is stored for you.`);
      return value;
    };
    const store = (k: string, value: string) => {
      const fresh = newSecretName(name, k, next);
      secrets!.set(fresh, value);
      stored.push(fresh);
      setField(next, k, refOf(fresh));
    };
    try {
      if (secrets && snap.version !== String(body.version)) throw new StoreConflictError(file);
      for (const k of SECRET_FIELDS) {
        const v = getField(next, k);
        if (v === '***') { setField(next, k, getField(current, k)); continue; } // unchanged masked value
        if (typeof v !== 'string' || !v) continue;
        if (isKeychainRef(v)) {
          if (!secrets) continue; // a console opened by the agent changes no secret: guarded below
          const item = refName(v);
          if (!secretNameFits(item, name, k, next)) {
            // The system was renamed or its address changed: the secret moves under a name that fits.
            if (!item.startsWith(`${currentName}.`)) throw new HttpError(400, `${k}: that secret belongs to another system.`);
            store(k, readSecret(item, k));
          } else if (v !== getField(current, k)) {
            readSecret(item, k); // a reference typed by hand must point at something that exists
          }
          continue;
        }
        if (isEnvRef(v)) continue;
        if (!secrets) {
          throw new HttpError(400, `${k}: write it as a reference such as \${env:SAP_${name.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}_${k.split('.').pop()!.toUpperCase()}} and set that variable where the server runs. Passwords are not stored in the file.`);
        }
        if (Buffer.byteLength(v) > MAX_SECRET_BYTES) throw new HttpError(400, `${k}: a secret can be at most ${MAX_SECRET_BYTES} bytes.`);
        if (!/^[A-Za-z0-9]/.test(name)) throw new HttpError(400, 'A system that keeps a secret in the store needs a name that starts with a letter or a digit.');
        try { store(k, v); } catch (e: any) {
          if (e instanceof HttpError) throw e;
          console.error(`[abap-adt-mcp] console: could not store a secret: ${e?.message || e}`);
          throw new HttpError(500, `The ${secrets.label} refused the secret. Check that it is unlocked, or write an environment reference instead.`);
        }
      }
      if (!opts.policyEditable) {
        const locked = 'Policy and TLS settings are read-only in a console opened by the agent. Open the console yourself (npx abap-adt-mcp ui) to change them.';
        if (!isDeepStrictEqual(protectedView(next), protectedView(current))) throw new HttpError(403, locked);
        if (from && isProtected(current)) throw new HttpError(403, locked);
        if (from && SECRET_FIELDS.some((k) => getField(current, k))) throw new HttpError(403, 'A system that holds a secret cannot be renamed in a console opened by the agent. Open the console yourself (npx abap-adt-mcp ui).');
        // A second entry for the same system would bypass the restrictions of the first.
        const origin = originKey(next.url);
        const shadowed = Object.entries(snap.raw).find(([k, v]) => k !== currentName && isProtected(v) && originKey((v as any)?.url) === origin);
        if (origin && shadowed) throw new HttpError(403, `${locked} "${shadowed[0]}" already points to this system with its own restrictions.`);
        // Credentials stay where they are: an agent could otherwise point a secret at its own host, or read the
        // server's environment by writing ${env:NAME} or ${NAME} into an address.
        const before = current ?? {};
        if (SECRET_FIELDS.some((k) => getField(next, k) !== getField(before, k))) {
          throw new HttpError(403, 'Secret references are read-only in a console opened by the agent. Open the console yourself (npx abap-adt-mcp ui) to change them.');
        }
        for (const [path, value] of stringLeaves(next)) {
          if (value.includes('${') && !SECRET_FIELDS.includes(path) && value !== getField(before, path)) {
            throw new HttpError(403, `${path}: environment references are only accepted in secret fields when the console is opened by the agent.`);
          }
        }
        // Whatever the spelling of authType, an entry that holds any secret keeps its addresses.
        if (current !== undefined && ['url', 'oauth.tokenUrl'].some((k) => getField(next, k) !== getField(before, k))
          && SECRET_FIELDS.some((k) => getField(before, k) || getField(next, k))) {
          throw new HttpError(403, 'The address of an entry that holds a password or secret cannot be changed in a console opened by the agent.');
        }
        // A system the agent adds starts read-only; the user widens it from their own console.
        if (current === undefined) next.policy = { ...(next.policy ?? {}), readOnly: true };
      }
      const raw: Record<string, any> = {};
      for (const [k, v] of Object.entries(snap.raw)) {
        if (k === currentName) raw[name] = next;
        // Any spelling the server accepts as a default ("yes", "1", true) gives way to the new default.
        else raw[k] = next.default === true && v && typeof v === 'object' ? (({ default: _d, ...rest }) => rest)(v as any) : v;
      }
      if (current === undefined) raw[name] = next;
      const result = state(writeStore(file, raw, String(body.version)));
      if (opts.policyEditable) opts.onSaved?.();
      if (secrets) {
        // The file points at the new items now: the ones it used to point at can go, unless another entry still uses them.
        const names = (e: any) => SECRET_FIELDS.map((k) => getField(e, k)).filter(isKeychainRef).map((v) => refName(v as string));
        const keep = new Set(Object.values(raw).flatMap(names));
        for (const old of names(current ?? {})) if (!keep.has(old)) { try { secrets.remove(old); } catch { /* best effort */ } }
      }
      return result;
    } catch (e) {
      if (secrets) undo();
      throw e;
    }
  }

  async function remove(name: string, version: string) {
    ensureWritable();
    const snap = readStore(file);
    const existing = own(snap.raw, name);
    if (existing === undefined) throw new HttpError(404, `No system named "${name}"`);
    if (!opts.policyEditable && isProtected(existing)) {
      throw new HttpError(403, 'This system has policy or TLS settings; delete it from a console you open yourself (npx abap-adt-mcp ui).');
    }
    if (!opts.policyEditable && SECRET_FIELDS.some((k) => getField(existing, k))) {
      throw new HttpError(403, 'A system that holds a secret cannot be deleted in a console opened by the agent. Open the console yourself (npx abap-adt-mcp ui).');
    }
    const { [name]: _gone, ...raw } = snap.raw;
    const result = state(writeStore(file, raw, version));
    if (opts.policyEditable) opts.onSaved?.();
    // The secrets this entry kept in the store go with it, unless another entry still points at them.
    if (secrets) {
      const refs = (e: any) => SECRET_FIELDS.map((k) => getField(e, k)).filter(isKeychainRef).map((v) => (v as string).slice('${keychain:'.length, -1));
      const still = new Set(Object.values(raw).flatMap(refs));
      for (const r of refs(existing)) if (!still.has(r)) { try { secrets.remove(r); } catch { /* best effort */ } }
    }
    return result;
  }

  async function test(name: string) {
    const entry = own(readStore(file).raw, name);
    if (entry === undefined) throw new HttpError(404, `No system named "${name}"`);
    let cfg;
    try { cfg = toSystemConfig(name, entry); } catch (e: any) { return { level: 'fail', text: e.message }; }
    return probeFn(cfg);
  }

  // The flag file lives next to the trace file in use, so a console given its own log files never touches the home directory.
  const traceNow = () => {
    const files = opts.logFiles ?? logFiles(env, home);
    const dir = path.dirname(files.trace);
    const { on, source, offAt, payload } = traceState(env, home, dir);
    return { dir, on, source, offAt, payload };
  };

  // The options of the Settings screen. The trace switch acts at once; the rest applies at the next server start.
  const autostart = opts.autostart ?? { state: () => autostartState({ home }), set: (on: boolean) => setAutostart(on, { home }) };
  const hosts = opts.hosts ?? { states: () => hostStates({ home }), set: (id: HostId, on: boolean) => setHost(id, on, { home }) };
  const hostsAskedFile = path.join(home, '.abap-adt-mcp', 'hosts-asked');
  const settingsView = async () => {
    const { warning } = readSettings(home);
    const { on, source, offAt, payload } = traceNow();
    return {
      settings: settingsState(env, home),
      toolsets: settableToolsets(),
      toolsetInfo: Object.fromEntries(settableToolsets().map((n) => [n, { title: TOOLSETS[n].title, description: TOOLSETS[n].description }])),
      trace: { on, source, offAt, payload },
      autostart: await autostart.state().catch(() => ({ supported: false, on: false })),
      hosts: await hosts.states().catch(() => []),
      // The first-run offer to connect the tools was answered (connected or declined): it is not shown again.
      hostsAsked: fs.existsSync(hostsAskedFile),
      uninstall: !!opts.uninstall,
      editable: opts.policyEditable,
      ...(warning ? { warning } : {}),
    };
  };

  // The About screen. Counts only: no system name, address or user leaves this computer in the text the user copies.
  const dataDir = path.join(home, '.abap-adt-mcp');
  const osName = () => (process.platform === 'win32' ? os.version() : process.platform === 'darwin' ? `macOS (Darwin ${os.release()})` : `${os.type()} ${os.release()}`) + ' ' + os.arch();
  const aboutView = async () => {
    const mcp = readLiveLock(path.join(dataDir, 'server.lock'));
    return {
      version: opts.about?.version ?? '', build: opts.about?.build ?? '', program: opts.about?.program ?? '',
      os: osName(),
      mcp: mcp ? { running: true, port: mcp.port } : { running: false },
      tools: (await hosts.states().catch(() => [])).filter((h) => h.connected).map((h) => h.name),
      systems: Object.keys(readStore(file).raw).filter((n) => !n.startsWith('_')).length,
      dataDir,
      canInstall: !!opts.update && opts.policyEditable,
    };
  };
  // Eclipse capture (developer mode): a proxy that lives as long as this console.
  const captureDir = path.join(dataDir, 'capture');
  let capture: CaptureHandle | undefined;
  const captureCa = () => loadCa(path.join(captureDir, 'ca'));
  const captureView = () => {
    const entries = listCaptures(captureDir);
    const eclipsePath = String(settingsState(env, home).find((s) => s.key === 'eclipsePath')?.value || '');
    return { on: !!capture, port: capture?.port ?? opts.capturePort ?? CAPTURE_PORT, eclipsePath, count: entries.length, entries: entries.slice(-300).reverse() };
  };
  const systemHosts = () => Object.values(readStore(file).raw).flatMap((e: any) => { try { return [new URL(String(e?.url)).hostname.toLowerCase()]; } catch { return []; } });
  // The CA bundles of the systems (tls.ca), so the capture reaches a system behind a company CA. insecureTls is not honoured: such a system is not captured.
  const systemCas = () => Object.values(readStore(file).raw).flatMap((e: any) => { try { const ca = loadPemMaterial(e?.tls?.ca, 'ca'); return ca ? [ca] : []; } catch { return []; } });
  const latestVersion = opts.latestVersion ?? githubLatest;
  let installing = false;

  async function route(req: http.IncomingMessage): Promise<unknown> {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const m = url.pathname.match(/^\/api\/systems\/([^/]+)(\/test|\/login|\/login\/open)?$/);
    const name = m ? decodeURIComponent(m[1]) : '';
    if (url.pathname === '/api/state' && req.method === 'GET') return state();
    if (url.pathname === '/api/schema' && req.method === 'GET') return { fields: FIELDS };
    if (url.pathname === '/api/alive' && req.method === 'POST') { const body = await readBody(req); opts.onAlive?.(body?.visible !== false); return { ok: true }; }
    if (url.pathname === '/api/launch' && req.method === 'POST') return { url: launchUrl() };
    if (m && !m[2] && req.method === 'PUT') return put(name, await readBody(req));
    if (m && !m[2] && req.method === 'DELETE') return remove(name, url.searchParams.get('version') || '');
    if (m && m[2] === '/test' && req.method === 'POST') return test(name);
    // The saved browser sign-in of one system: cleared, or its folder shown.
    if (m && m[2] === '/login' && req.method === 'DELETE') {
      if (!opts.policyEditable) throw new HttpError(403, 'A saved sign-in can only be cleared from a console you open yourself.');
      const dir = loginDirOf(name);
      try { fs.rmSync(dir, { recursive: true, force: true }); }
      catch (e: any) { throw new HttpError(409, `The sign-in folder is in use; close the sign-in window and try again (${e?.code || e?.message || e}).`); }
      return { cleared: true };
    }
    if (m && m[2] === '/login/open' && req.method === 'POST') {
      const dir = loginDirOf(name);
      if (!fs.existsSync(dir)) throw new HttpError(409, 'There is no saved sign-in for this system yet.');
      (opts.openFolder ?? openFolder)(dir);
      return { opened: true };
    }
    if (url.pathname === '/api/trace' && req.method === 'PUT') {
      const body = await readBody(req);
      if (!opts.policyEditable) throw new HttpError(403, 'The HTTP trace can only be switched from a console you open yourself (npx abap-adt-mcp ui).');
      if (typeof body.on !== 'boolean') throw new HttpError(400, 'on must be true or false');
      const now = traceNow();
      if (now.source === 'env' && !body.on) throw new HttpError(409, 'The trace is fixed on by the server configuration (MCP_ADT_TRACE_FILE).');
      if (body.payload !== undefined && typeof body.payload !== 'boolean') throw new HttpError(400, 'payload must be true or false');
      if (now.source !== 'env') setTraceSwitch(body.on, now.dir, body.payload === true);
      const { on, source, offAt, payload } = traceNow();
      return { on, source, offAt, payload };
    }
    if (url.pathname === '/api/hosts/asked' && req.method === 'PUT') {
      if (!opts.policyEditable) throw new HttpError(403, 'Connected tools can only be changed from a console you open yourself (npx abap-adt-mcp ui).');
      fs.mkdirSync(path.dirname(hostsAskedFile), { recursive: true, mode: 0o700 });
      fs.writeFileSync(hostsAskedFile, new Date().toISOString() + '\n', { mode: 0o600 });
      opts.onSetupDone?.();
      return { hostsAsked: true };
    }
    if (url.pathname === '/api/hosts' && req.method === 'PUT') {
      const body = await readBody(req);
      // A console opened by the agent must not wire the agent's own host to another server.
      if (!opts.policyEditable) throw new HttpError(403, 'Connected tools can only be changed from a console you open yourself (npx abap-adt-mcp ui).');
      if (typeof body.id !== 'string' || typeof body.on !== 'boolean') throw new HttpError(400, 'id and on are required');
      try { return await hosts.set(body.id as HostId, body.on); } catch (e: any) { throw new HttpError(409, String(e?.message || e)); }
    }
    if (url.pathname === '/api/about' && req.method === 'GET') return aboutView();
    if (url.pathname === '/api/about/folder' && req.method === 'POST') { (opts.openFolder ?? openFolder)(dataDir); return { opened: true }; }
    if (url.pathname === '/api/about/update' && req.method === 'POST') {
      let latest: string;
      try { latest = await latestVersion(); } catch (e: any) { throw new HttpError(502, `Could not ask for the latest version: ${e?.message || e}`); }
      const current = opts.about?.version ?? '';
      return { current, latest: latest.replace(/^v/, ''), newer: newer(latest, current), url: `https://github.com/${REPO}/releases/latest` };
    }
    // Downloads, checks and installs the latest release, then the console starts again from the new program.
    if (url.pathname === '/api/about/update/install' && req.method === 'POST') {
      if (!opts.policyEditable) throw new HttpError(403, 'Updates can only be installed from a console you open yourself (npx abap-adt-mcp ui).');
      if (!opts.update) throw new HttpError(409, 'This program cannot update itself: it was not started from the installed application.');
      if (installing) throw new HttpError(409, 'An update is already being installed.');
      installing = true;
      try { await opts.update.install(); } catch (e: any) { installing = false; throw new HttpError(502, String(e?.message || e)); }
      return { restarting: true };
    }
    if (url.pathname === '/api/uninstall' && req.method === 'POST') {
      if (!opts.policyEditable) throw new HttpError(403, 'The application can only be uninstalled from a console you open yourself.');
      if (!opts.uninstall) throw new HttpError(409, 'There is no installed application to uninstall here.');
      // The tools go first: left connected, they would keep the address of a program that is gone.
      for (const h of await hosts.states().catch(() => [])) {
        if (h.connected) await hosts.set(h.id, false).catch(() => undefined);
      }
      fs.rmSync(hostsAskedFile, { force: true });
      try { await opts.uninstall(); } catch (e: any) { throw new HttpError(409, String(e?.message || e)); }
      return { uninstalled: true };
    }
    if (url.pathname === '/api/autostart' && req.method === 'PUT') {
      const body = await readBody(req);
      if (!opts.policyEditable) throw new HttpError(403, 'Starting with the computer can only be changed from a console you open yourself (npx abap-adt-mcp ui).');
      if (typeof body.on !== 'boolean') throw new HttpError(400, 'on must be true or false');
      try { return await autostart.set(body.on); } catch (e: any) { throw new HttpError(409, String(e?.message || e)); }
    }
    if (url.pathname === '/api/settings' && req.method === 'GET') return settingsView();
    if (url.pathname === '/api/settings' && req.method === 'PUT') {
      const body = await readBody(req);
      if (!opts.policyEditable) throw new HttpError(403, 'Settings can only be changed from a console you open yourself (npx abap-adt-mcp ui).');
      if (!body || typeof body.values !== 'object' || body.values === null || Array.isArray(body.values)) throw new HttpError(400, 'Missing "values"');
      const fixed = settingsState(env, home).filter((s) => s.source === 'env' && Object.prototype.hasOwnProperty.call(body.values, s.key));
      if (fixed.length) throw new HttpError(409, `${fixed.map((s) => s.key).join(', ')}: fixed by the server configuration, so it cannot be changed here.`);
      writeSettings(home, { ...readSettings(home).values, ...body.values });
      opts.onSaved?.();
      return settingsView();
    }
    if (url.pathname === '/api/logs' || url.pathname === '/api/logs/export') {
      const kind = url.searchParams.get('kind');
      if (kind !== 'audit' && kind !== 'trace') throw new HttpError(400, 'kind must be "audit" or "trace"');
      const files = opts.logFiles ?? logFiles(env, home);
      const q = url.searchParams;
      const filter: LogFilter = {
        destination: q.get('destination') || undefined,
        tool: q.get('tool') || undefined,
        problems: q.get('problems') === '1',
        since: q.get('since') || undefined,
        limit: q.get('limit') ? Number(q.get('limit')) : undefined,
      };
      if (url.pathname === '/api/logs/export' && req.method === 'GET') {
        const page = readLog(files[kind], { ...filter, limit: 5000 });
        const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
        return { filename: `abap-adt-mcp-${kind}-${stamp}.jsonl`, content: exportLog(kind, page.entries) };
      }
      if (req.method === 'GET') {
        const { on, source, offAt, payload } = traceNow();
        return { kind, ...readLog(files[kind], filter), ...(kind === 'trace' ? { trace: { on, source, offAt, payload } } : {}) };
      }
      if (req.method === 'DELETE') {
        // The audit trail records what the agent did: an agent-opened console cannot erase it.
        if (!opts.policyEditable) throw new HttpError(403, 'Logs can only be cleared from a console you open yourself (npx abap-adt-mcp ui).');
        clearLog(files[kind]);
        return { kind, ...readLog(files[kind], {}) };
      }
    }
    if (url.pathname.startsWith('/api/capture')) {
      if (settingsState(env, home).find((s) => s.key === 'developer')?.value !== true) throw new HttpError(403, 'Developer mode is off (Settings).');
      if (url.pathname === '/api/capture' && req.method === 'GET') return captureView();
      // The files hold what the person looked at in Eclipse, tables the policy closes included.
      if (!opts.policyEditable) throw new HttpError(403, 'The Eclipse capture can only be used from a console you open yourself (npx abap-adt-mcp ui).');
      if (url.pathname === '/api/capture/file' && req.method === 'GET') {
        const content = readCapture(captureDir, url.searchParams.get('name') || '');
        if (content === undefined) throw new HttpError(404, 'No such captured call');
        return { content };
      }
      if (url.pathname === '/api/capture/export' && req.method === 'GET') {
        const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
        const content = listCaptures(captureDir).map((e) => `##### ${e.file}\n${readCapture(captureDir, e.file) ?? ''}`).join('\n');
        return { filename: `abap-adt-mcp-eclipse-${stamp}.txt`, content };
      }
      if (url.pathname === '/api/capture' && req.method === 'PUT') {
        const body = await readBody(req);
        if (typeof body.on !== 'boolean') throw new HttpError(400, 'on must be true or false');
        if (body.on && !capture) {
          const hostsNow = systemHosts(); // read once: a system added later needs the capture switched off and on
          try { capture = await startCapture({ dir: captureDir, port: opts.capturePort ?? CAPTURE_PORT, ca: captureCa(), intercept: (h) => isSapHost(h, hostsNow), upstreamCa: systemCas() }); }
          catch (e: any) { throw new HttpError(409, e?.code === 'EADDRINUSE' ? `Port ${opts.capturePort ?? CAPTURE_PORT} is in use by another program.` : String(e?.message || e)); }
        } else if (!body.on && capture) { await capture.close(); capture = undefined; }
        return captureView();
      }
      if (url.pathname === '/api/capture' && req.method === 'DELETE') { clearCaptures(captureDir); return captureView(); }
      if (url.pathname === '/api/capture/eclipse' && req.method === 'POST') {
        const body = await readBody(req);
        if (typeof body.path === 'string') writeSettings(home, { ...readSettings(home).values, eclipsePath: body.path });
        const eclipse = captureView().eclipsePath;
        if (!eclipse) throw new HttpError(409, 'The Eclipse location is not set.');
        if (!fs.existsSync(eclipse)) throw new HttpError(409, `Nothing found at ${eclipse}.`);
        try { await (opts.openEclipse ?? openEclipse)(eclipse, captureCa()); } catch (e: any) { throw new HttpError(409, `Eclipse did not start: ${e?.message || e}`); }
        return { ...captureView(), opened: true };
      }
    }
    if (url.pathname === '/api/saplogon' && req.method === 'GET') {
      // Read-only proposals; saving goes through PUT /api/systems like any entry.
      const found = readSapLogon(opts.sapLogonFiles ?? landscapeFiles(process.platform, env, home));
      return { files: found.files, proposals: proposeEntries(found.services, Object.keys(readStore(file).raw)) };
    }
    throw new HttpError(url.pathname.startsWith('/api/') ? 405 : 404, 'Not found');
  }

  const server = http.createServer(async (req, res) => {
    const send = (status: number, body: unknown, type = 'application/json; charset=utf-8') => {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      });
      res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    const host = String(req.headers.host || '');
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(421, { error: 'Wrong host' });
    const launch = req.method === 'GET' && req.url?.match(/^\/launch\/([A-Za-z0-9_-]+)$/);
    if (launch) {
      const expires = launches.get(launch[1]);
      launches.delete(launch[1]);
      if (!expires || expires < Date.now()) return send(404, { error: 'This link was already used or has expired' });
      res.writeHead(302, { Location: `/#token=${token}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
      return res.end();
    }
    if (!req.url?.startsWith('/api/')) {
      if (req.method === 'GET' && (req.url === '/' || req.url?.startsWith('/?'))) return send(200, PAGE_HTML, 'text/html; charset=utf-8');
      if (req.method === 'GET' && req.url === '/favicon.svg') return send(200, APP_ICON_SVG, 'image/svg+xml');
      if (req.method === 'GET' && req.url === '/author.jpg') return send(200, Buffer.from(AUTHOR_PHOTO_JPEG_BASE64, 'base64'), 'image/jpeg');
      // Windows draws the taskbar button of the console window from this one.
      if (req.method === 'GET' && req.url === '/favicon.ico') {
        try { return send(200, defaultIcon('icon.ico'), 'image/x-icon'); } catch { return send(404, { error: 'Not found' }); }
      }
      return send(404, { error: 'Not found' });
    }
    const given = Buffer.from(String(req.headers['x-console-token'] || ''));
    if (given.length !== tokenBuf.length || !crypto.timingSafeEqual(given, tokenBuf)) return send(401, { error: 'Missing or wrong console token' });
    try {
      send(200, await route(req));
    } catch (e: any) {
      if (e instanceof HttpError) return send(e.status, { error: e.message });
      if (e instanceof StoreConflictError) return send(409, { error: e.message });
      if (e instanceof SettingsValidationError) return send(422, { error: e.message, fields: e.problems });
      if (e instanceof StoreValidationError) {
        // Validation runs over the whole file: say which system is wrong, it may not be the one being saved.
        const system = e.message.match(/^System "([^"]+)"/)?.[1];
        return send(422, { error: e.message, ...(system ? { system } : {}) });
      }
      // Anything else (a file system error, a bug) stays in this process: the page gets no paths or stack details.
      console.error(`[abap-adt-mcp] console request failed: ${e?.stack || e}`);
      send(500, { error: 'The console could not complete this request. See the log of the process that runs it.' });
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port ?? 0, '127.0.0.1', () => {
      port = (server.address() as any).port;
      resolve({
        url: `http://127.0.0.1:${port}/#token=${token}`,
        port,
        token,
        launchUrl,
        close: async () => { await capture?.close(); capture = undefined; await new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); }); },
      });
    });
  });
}
