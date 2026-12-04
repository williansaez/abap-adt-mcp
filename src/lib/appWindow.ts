import { spawn } from 'child_process';
import fs from 'fs';
import { candidateBrowsers } from './browserLogin.js';
import { openBrowser } from './openBrowser.js';

/** The browser to run as an app window (Edge, then Chrome, then the rest) and its arguments; undefined when none is installed. */
export function appWindowCommand(
  url: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  exists: (p: string) => boolean = fs.existsSync,
): { cmd: string; args: string[] } | undefined {
  const all = candidateBrowsers(platform, env);
  const rank = (p: string) => (/edge/i.test(p) ? 0 : /chrome/i.test(p) ? 1 : 2);
  const cmd = all.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i).map((x) => x.p).find(exists);
  return cmd ? { cmd, args: [`--app=${url}`] } : undefined;
}

/** Open the console in its own app-style window; any failure falls back to the default browser. */
export function openAppWindow(url: string): void {
  const c = appWindowCommand(url);
  if (!c) return openBrowser(url);
  try {
    const child = spawn(c.cmd, c.args, { detached: true, stdio: 'ignore' });
    child.on('error', () => openBrowser(url));
    child.unref();
  } catch {
    openBrowser(url);
  }
}
