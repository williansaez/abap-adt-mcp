/**
 * `abap-adt-mcp connect`: what a host (Claude Desktop, Claude Code, Codex ...) starts. It is a thin
 * stdio bridge to the MCP server that lives in the application, so the application owns the server:
 * it starts with the computer, restarts and updates, and the host never notices. When the server is
 * replaced, the bridge connects to the new one and repeats the host's initialization for it.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { isInitializeRequest, isInitializedNotification, isJSONRPCRequest, JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import { ConsoleLock, readLiveLock, serverLockPath } from './consoleLock.js';
import { macLauncherPath, windowsStartupVbs } from './autostart.js';

/** Where the macOS application that last ran is (written by the console when the app starts it). */
export const appPathFile = (home = os.homedir()) => path.join(home, '.abap-adt-mcp', 'app-path');

/** Start the application in the background: the real app when it is installed, else this program's own console. */
export function startApplication(home = os.homedir(), platform: NodeJS.Platform = process.platform): void {
  const detached = (cmd: string, args: string[]) => { try { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch { /* reported by the wait that follows */ } };
  if (platform === 'darwin') {
    let recorded = '';
    try { recorded = fs.readFileSync(appPathFile(home), 'utf8').trim(); } catch { /* never ran as an app */ }
    const launcher = [recorded, macLauncherPath(home)].find((p) => p && fs.existsSync(p));
    if (launcher) return detached(launcher, ['--background']);
  }
  if (platform === 'win32' && fs.existsSync(windowsStartupVbs(home))) return detached('wscript.exe', [windowsStartupVbs(home)]);
  // Not installed as an application (npx, a plain node run): this program serves the console and the MCP server itself.
  const self = (globalThis as any).__ABAP_ADT_MCP_BUNDLED__ === true ? [] : [process.argv[1]];
  detached(process.execPath, [...self, 'ui', '--no-window']);
}

export interface BridgeOpts {
  lockFile?: string;
  start?: () => void;
  /** How long to wait for the application's server after starting it. */
  waitMs?: number;
  stdio?: StdioServerTransport;
  /** The stream whose end means the host left (the transport's own input), and what to do then; tests replace both. */
  input?: NodeJS.ReadableStream;
  onEnd?: () => void;
}

async function findServer(opts: Required<Pick<BridgeOpts, 'lockFile' | 'start' | 'waitMs'>>): Promise<ConsoleLock> {
  let lock = readLiveLock(opts.lockFile);
  if (lock) return lock;
  opts.start();
  for (const end = Date.now() + opts.waitMs; Date.now() < end;) {
    await new Promise((r) => setTimeout(r, 300));
    lock = readLiveLock(opts.lockFile);
    if (lock) return lock;
  }
  throw new Error('the ABAP ADT MCP application did not start. Open "ABAP ADT MCP" and try again.');
}

export async function runBridge(options: BridgeOpts = {}): Promise<void> {
  const opts = { lockFile: options.lockFile ?? serverLockPath(), start: options.start ?? (() => startApplication()), waitMs: options.waitMs ?? 40_000 };
  const stdio = options.stdio ?? new StdioServerTransport();
  let http: StreamableHTTPClientTransport | undefined;
  let init: JSONRPCMessage | undefined;       // the host's initialize request, repeated for a new server
  let initialized: JSONRPCMessage | undefined;
  let replays = 0;
  const waiting = new Map<string, () => void>(); // answers to a repeated initialize: for the bridge, not the host

  const connect = async (repeat: boolean): Promise<StreamableHTTPClientTransport> => {
    const lock = await findServer(opts);
    const t = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${lock.port}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${lock.token}` } } });
    t.onmessage = (m) => {
      const id = (m as any).id;
      const mine = typeof id === 'string' ? waiting.get(id) : undefined;
      if (mine) { waiting.delete(id); mine(); return; }
      void stdio.send(m).catch(() => undefined);
    };
    t.onerror = () => undefined; // a dropped stream shows on the next message, which reconnects
    await t.start();
    if (repeat && init) {
      const id = `bridge-init-${++replays}`;
      const answered = new Promise<void>((resolve, reject) => {
        waiting.set(id, resolve);
        setTimeout(() => reject(new Error('the server did not answer the initialization')), 15_000).unref();
      });
      answered.catch(() => undefined); // when the send below fails nobody awaits it, and its timeout would end the process
      await t.send({ ...(init as any), id });
      await answered;
      if (initialized) await t.send(initialized);
    }
    return t;
  };

  let chain: Promise<unknown> = Promise.resolve(); // one message at a time keeps the order of the host
  const forward = async (m: JSONRPCMessage): Promise<void> => {
    if (isInitializeRequest(m)) init = m;
    if (isInitializedNotification(m)) initialized = m;
    try {
      http ??= await connect(false);
      await http.send(m);
    } catch {
      // The server went away (application restarted or updated) or the session expired: connect again, once.
      try {
        await http?.close().catch(() => undefined);
        http = undefined;
        http = await connect(!isInitializeRequest(m));
        await http.send(m);
      } catch (e: any) {
        http = undefined;
        if (isJSONRPCRequest(m)) await stdio.send({ jsonrpc: '2.0', id: m.id, error: { code: -32000, message: `ABAP ADT MCP: ${e?.message || e}` } }).catch(() => undefined);
      }
    }
  };

  stdio.onmessage = (m) => { chain = chain.then(() => forward(m)); };
  // The host closing its end is the only sign that it is gone: without this the bridge would stay behind.
  const leave = () => { void chain.then(() => http?.terminateSession().catch(() => undefined)).finally(() => (options.onEnd ?? (() => process.exit(0)))()); };
  stdio.onclose = leave;
  (options.input ?? process.stdin).once('end', leave).once('close', leave);
  await stdio.start();
}
