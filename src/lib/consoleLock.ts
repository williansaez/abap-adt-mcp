import fs from 'fs';
import os from 'os';
import path from 'path';

/** `build` names the program that runs the console; a lock written before 3.0.0 has none. */
export interface ConsoleLock { pid: number; port: number; token: string; build?: string }

export const defaultLockPath = () => path.join(os.homedir(), '.abap-adt-mcp', 'console.lock');
/** The MCP server the application runs (lib/bridge.ts connects the hosts to it): same shape, its own port and token. */
export const serverLockPath = () => path.join(os.homedir(), '.abap-adt-mcp', 'server.lock');

/** Written 0600 (the token opens the console API): temp file, then rename. */
export function writeLock(lock: ConsoleLock, file = defaultLockPath()): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(lock), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** The lock when its process still runs; undefined when missing, unreadable or stale. */
export function readLiveLock(file = defaultLockPath()): ConsoleLock | undefined {
  let lock: ConsoleLock;
  try { lock = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return undefined; }
  if (!Number.isInteger(lock?.pid) || !Number.isInteger(lock?.port) || typeof lock?.token !== 'string') return undefined;
  try { process.kill(lock.pid, 0); } catch (e: any) { if (e?.code !== 'EPERM') return undefined; }
  return lock;
}

/** Removes the lock; with onlyIfPid, only when it still belongs to that process. */
export function removeLock(onlyIfPid?: number, file = defaultLockPath()): void {
  try {
    if (onlyIfPid !== undefined && JSON.parse(fs.readFileSync(file, 'utf8')).pid !== onlyIfPid) return;
    fs.unlinkSync(file);
  } catch { /* already gone */ }
}

/** Ask a process to end (SIGTERM) and wait for it; true once it is gone. */
export async function stopProcess(pid: number, waitMs = 5000): Promise<boolean> {
  try { process.kill(pid, 'SIGTERM'); } catch { return true; }
  for (const end = Date.now() + waitMs; Date.now() < end;) {
    await new Promise((r) => setTimeout(r, 100));
    try { process.kill(pid, 0); } catch (e: any) { if (e?.code !== 'EPERM') return true; }
  }
  return false;
}
