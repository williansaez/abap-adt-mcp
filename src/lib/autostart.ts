/**
 * "Start with the computer": the installed application starts in the background when the user signs in
 * (menu bar item on macOS, notification area icon on Windows), without opening the console window.
 * macOS: a LaunchAgent in ~/Library/LaunchAgents. Windows: a value under the user's Run key.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { SHORTCUT_NAME, Runner, defaultRun, binDir } from './shortcuts.js';

export interface AutostartOpts { home?: string; platform?: NodeJS.Platform; run?: Runner; argv?: string[] }
export interface AutostartState { supported: boolean; on: boolean }

const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const AGENT_ID = 'io.github.williansaez.abap-adt-mcp';

export const macAgentPath = (home: string) => path.join(home, 'Library', 'LaunchAgents', `${AGENT_ID}.plist`);
export const macLauncherPath = (home: string) => path.join(home, 'Applications', `${SHORTCUT_NAME}.app`, 'Contents', 'MacOS', 'launcher');
export const windowsStartupVbs = (home: string) => path.join(binDir(home), 'startup.vbs');

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function macAgentPlist(launcher: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${AGENT_ID}</string>
  <key>ProgramArguments</key><array><string>${xml(launcher)}</string><string>--background</string></array>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
`;
}

/** The launcher of the macOS application that started this process (`ui --native --app <path>`), when there is one. */
function runningApp(argv: string[]): string | undefined {
  const i = argv.indexOf('--app');
  return i >= 0 && argv[i + 1] ? argv[i + 1] : undefined;
}

/** Only an installed application can start with the computer: `npx` and a plain `node` run have nothing to start. */
function installed(platform: NodeJS.Platform, home: string, argv: string[] = process.argv): string | undefined {
  const file = platform === 'darwin' ? runningApp(argv) ?? macLauncherPath(home) : platform === 'win32' ? windowsStartupVbs(home) : undefined;
  return file && fs.existsSync(file) ? file : undefined;
}

export async function autostartState(opts: AutostartOpts = {}): Promise<AutostartState> {
  const { home = os.homedir(), platform = process.platform, run = defaultRun, argv = process.argv } = opts;
  if (!installed(platform, home, argv)) return { supported: false, on: false };
  if (platform === 'darwin') return { supported: true, on: fs.existsSync(macAgentPath(home)) };
  const r = await run('reg.exe', ['query', RUN_KEY, '/v', SHORTCUT_NAME]);
  return { supported: true, on: r.code === 0 };
}

export async function setAutostart(on: boolean, opts: AutostartOpts = {}): Promise<AutostartState> {
  const { home = os.homedir(), platform = process.platform, run = defaultRun, argv = process.argv } = opts;
  const target = installed(platform, home, argv);
  if (!target) throw new Error('Starting with the computer needs the installed application.');
  if (platform === 'darwin') {
    const file = macAgentPath(home);
    if (on) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, macAgentPlist(target), { mode: 0o644 });
    } else {
      fs.rmSync(file, { force: true });
    }
    return { supported: true, on };
  }
  const r = on
    ? await run('reg.exe', ['add', RUN_KEY, '/v', SHORTCUT_NAME, '/t', 'REG_SZ', '/d', `wscript.exe "${target}"`, '/f'])
    : await run('reg.exe', ['delete', RUN_KEY, '/v', SHORTCUT_NAME, '/f']);
  // Deleting a value that is not there is not a failure.
  if (r.code !== 0 && on) throw new Error(`Could not change the startup entry: ${r.stderr.trim() || r.stdout.trim()}`);
  return { supported: true, on };
}
