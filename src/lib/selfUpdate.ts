/**
 * Updates the standalone application from its GitHub Release, without the user downloading anything.
 * The file of this platform is fetched from releases/latest/download, checked against the SHA256SUMS of the
 * same release and, on macOS, against its Developer ID signature and Gatekeeper. It is then installed the way
 * the setup programs do it (lib/shortcuts.ts installShortcuts, packaging/windows/setup.iss).
 *
 * Two ways in: the About screen installs at once and restarts the console; the "update by itself" setting
 * downloads in the background, and the next start installs the downloaded file before the console opens.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { spawn } from 'child_process';
import { binDir, defaultRun, Runner } from './shortcuts.js';

export const REPO = 'williansaez/abap-adt-mcp';
const DOWNLOAD = `https://github.com/${REPO}/releases/latest/download/`;

export const updateDir = (home = os.homedir()) => path.join(home, '.abap-adt-mcp', 'update');

/** True when version a is later than b; numbers only, "v" and suffixes ignored. */
export function newer(a: string, b: string): boolean {
  const n = (v: string) => v.replace(/^v/, '').split(/[.+-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** The release file of this computer (.github/workflows/sea-binaries.yml); undefined where there is none. */
export function assetFor(platform: NodeJS.Platform = process.platform, arch: string = process.arch): string | undefined {
  if (platform === 'darwin') return arch === 'arm64' ? 'abap-adt-mcp-mac-arm64.dmg' : arch === 'x64' ? 'abap-adt-mcp-mac-x64.dmg' : undefined;
  if (platform === 'win32') return arch === 'x64' || arch === 'arm64' ? 'abap-adt-mcp-win-x64.zip' : undefined;
  return undefined;
}

/** The hash SHA256SUMS gives for a file (sha256sum format: "<hex>  <name>"). */
export function sumFor(sums: string, name: string): string | undefined {
  for (const line of sums.split(/\r?\n/)) {
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line.trim());
    if (m && m[2] === name) return m[1].toLowerCase();
  }
  return undefined;
}

export async function latestVersion(): Promise<string> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'abap-adt-mcp' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return String(((await res.json()) as any).tag_name || '').replace(/^v/, '');
}

async function sha256(file: string): Promise<string> {
  const h = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), h);
  return h.digest('hex');
}

/**
 * Downloads the release file of `version` (the latest) into the update folder and checks its hash. Returns its
 * path. A file already there for that version, with the right hash, is not fetched again.
 */
export async function download(version: string, home = os.homedir()): Promise<string> {
  const name = assetFor();
  if (!name) throw new Error(`No release file for ${process.platform} ${process.arch}.`);
  const sumsRes = await fetch(DOWNLOAD + 'SHA256SUMS', { signal: AbortSignal.timeout(15000) });
  if (!sumsRes.ok) throw new Error(`Could not get SHA256SUMS (HTTP ${sumsRes.status}).`);
  const want = sumFor(await sumsRes.text(), name);
  if (!want) throw new Error(`SHA256SUMS lists no ${name}.`);
  const dir = updateDir(home);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  if (fs.existsSync(file) && (await sha256(file)) === want && readStaged(home)?.version === version) return file;
  for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  const res = await fetch(DOWNLOAD + name, { signal: AbortSignal.timeout(10 * 60_000) });
  if (!res.ok || !res.body) throw new Error(`Could not download ${name} (HTTP ${res.status}).`);
  const tmp = file + '.part';
  await pipeline(Readable.fromWeb(res.body as any), fs.createWriteStream(tmp));
  const got = await sha256(tmp);
  if (got !== want) { fs.rmSync(tmp, { force: true }); throw new Error(`${name} does not match SHA256SUMS: the download was refused.`); }
  fs.renameSync(tmp, file);
  fs.writeFileSync(path.join(dir, 'staged.json'), JSON.stringify({ version, file: name, sha256: want }));
  return file;
}

/** The update downloaded and checked earlier, waiting for the next start. */
export function readStaged(home = os.homedir()): { version: string; file: string; sha256: string } | undefined {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(updateDir(home), 'staged.json'), 'utf8'));
    return typeof s?.version === 'string' && typeof s?.file === 'string' && typeof s?.sha256 === 'string' ? s : undefined;
  } catch { return undefined; }
}

/** The staged file, checked again: it waited on disk since the download. */
export async function stagedFile(home = os.homedir()): Promise<string> {
  const s = readStaged(home);
  if (!s) throw new Error('No update is waiting.');
  const file = path.join(updateDir(home), path.basename(s.file));
  if ((await sha256(file)) !== s.sha256) throw new Error(`${s.file} changed since it was downloaded.`);
  return file;
}

export function clearStaged(home = os.homedir()): void {
  fs.rmSync(updateDir(home), { recursive: true, force: true });
}

/** The .app bundle the running program sits in (…/X.app/Contents/Resources/abap-adt-mcp), if any. */
export function bundleOf(exe: string): string | undefined {
  const m = /^(.*\.app)\/Contents\/Resources\/[^/]+$/.exec(exe);
  return m ? m[1] : undefined;
}

const must = async (run: Runner, cmd: string, args: string[], what: string): Promise<string> => {
  const r = await run(cmd, args);
  if (r.code !== 0) throw new Error(`${what}: ${(r.stderr || r.stdout).trim() || `exit code ${r.code}`}`);
  return r.stdout + r.stderr;
};

const teamOf = async (run: Runner, target: string): Promise<string | undefined> => {
  const r = await run('codesign', ['-dv', '--verbose=2', target]);
  const m = /TeamIdentifier=(\S+)/.exec(r.stderr + r.stdout);
  return m && m[1] !== 'not' ? m[1] : undefined;
};

/**
 * Installs a downloaded release file over the running program. The file was already checked against
 * SHA256SUMS; on macOS the application inside the disk image must also pass Gatekeeper and carry the
 * same Developer ID team as the running program, when that one has a team.
 */
export async function install(file: string, opts: { exe?: string; home?: string; run?: Runner } = {}): Promise<void> {
  const { exe = process.execPath, home = os.homedir(), run = defaultRun } = opts;
  if (process.platform === 'win32') {
    const dir = path.join(path.dirname(file), 'setup');
    fs.rmSync(dir, { recursive: true, force: true });
    const ps = (s: string) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', s];
    const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
    await must(run, 'powershell.exe', ps(`Expand-Archive -LiteralPath ${q(file)} -DestinationPath ${q(dir)} -Force`), 'Could not open the download');
    const setup = path.join(dir, 'abap-adt-mcp-setup-win-x64.exe');
    if (!fs.existsSync(setup)) throw new Error('The download holds no setup program.');
    // The setup program runs the new executable's "install": the running one is renamed aside, the new one takes its place.
    await must(run, 'powershell.exe', ps(`$p = Start-Process -FilePath ${q(setup)} -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART' -Wait -PassThru; exit $p.ExitCode`), 'The setup program failed');
    return;
  }
  if (process.platform !== 'darwin') throw new Error(`Updating is not supported on ${process.platform}.`);
  const vol = fs.mkdtempSync(path.join(os.tmpdir(), 'abap-adt-mcp-update-'));
  await must(run, 'hdiutil', ['attach', file, '-nobrowse', '-readonly', '-mountpoint', vol], 'Could not open the disk image');
  try {
    const app = path.join(vol, 'ABAP ADT MCP.app');
    const server = path.join(app, 'Contents', 'Resources', 'abap-adt-mcp');
    if (!fs.existsSync(server)) throw new Error('The disk image holds no application.');
    await must(run, 'codesign', ['--verify', '--deep', '--strict', app], 'The new application has no valid signature');
    await must(run, 'spctl', ['--assess', '--type', 'execute', app], 'Gatekeeper refused the new application');
    const mine = await teamOf(run, exe), theirs = await teamOf(run, app);
    if (mine && mine !== theirs) throw new Error(`The new application is signed by another developer (${theirs ?? 'none'}, expected ${mine}).`);
    const bundle = bundleOf(exe);
    if (bundle) {
      // The application the user opens: replaced whole, next to itself, then the old one goes.
      const fresh = `${bundle}.new`, old = `${bundle}.old`;
      fs.rmSync(fresh, { recursive: true, force: true });
      fs.rmSync(old, { recursive: true, force: true });
      await must(run, 'ditto', [app, fresh], 'Could not copy the new application');
      fs.renameSync(bundle, old);
      fs.renameSync(fresh, bundle);
      fs.rmSync(old, { recursive: true, force: true });
      // A copy in the user's folder (an earlier "install") follows, so the tools that point at it run the same version.
      const inBin = path.join(binDir(home), 'abap-adt-mcp');
      if (fs.existsSync(inBin)) { fs.copyFileSync(server, inBin + '.new'); fs.chmodSync(inBin + '.new', 0o755); fs.renameSync(inBin + '.new', inBin); }
    } else {
      await must(run, server, ['install'], 'The new program could not install itself');
    }
  } finally {
    await run('hdiutil', ['detach', vol, '-force']).catch(() => undefined);
    fs.rmSync(vol, { recursive: true, force: true });
  }
}

/**
 * Starts the updated program in place of this one, from a console that is open. macOS application: the
 * application opens again (its window loads the new console). Elsewhere: the new console takes over from
 * this one (lib/consoleLock.ts), and on Windows the notification area icon follows it.
 */
export function restartConsole(opts: { argv?: string[]; exe?: string; closeWindow?: () => Promise<void> } = {}): Promise<void> {
  const { argv = process.argv, exe = process.execPath } = opts;
  const at = argv.indexOf('--app'), launcher = at >= 0 ? argv[at + 1] : undefined;
  const bundle = launcher && /^(.*\.app)\/Contents\/MacOS\/[^/]+$/.exec(launcher)?.[1];
  if (process.platform === 'darwin' && argv.includes('--native') && bundle) {
    spawn('/bin/sh', ['-c', 'sleep 1; /usr/bin/open "$0"', bundle], { detached: true, stdio: 'ignore' }).unref();
    // The application ends; this process follows when its end of stdin closes.
    try { process.kill(process.ppid, 'SIGTERM'); } catch { process.exit(0); }
    return Promise.resolve();
  }
  return (opts.closeWindow ?? (async () => undefined))().then(() => {
    spawn(exe, ['ui'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  });
}
