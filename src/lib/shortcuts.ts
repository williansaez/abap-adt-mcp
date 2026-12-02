import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';

export const SHORTCUT_NAME = 'ABAP ADT MCP';

export type Runner = (cmd: string, args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>;
export type IconName = 'icon.icns' | 'icon.ico' | 'launcher';
export type IconReader = (name: IconName) => Buffer;
export interface ShortcutOpts { home?: string; platform?: NodeJS.Platform; run?: Runner; icon?: IconReader }

// The single executable carries the icons as SEA assets; the npm package has them in assets/ next to dist/.
const defaultIcon: IconReader = (name) =>
  (globalThis as any).__ABAP_ADT_MCP_BUNDLED__ === true
    ? Buffer.from(require('node:sea').getAsset(name))
    : fs.readFileSync(path.join(__dirname, '..', '..', 'assets', name));

/** Write the icon next to the shortcut; a missing icon never stops the install. */
function writeIcon(read: IconReader, name: IconName, target: string): boolean {
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, read(name));
    return true;
  } catch { return false; }
}

const defaultRun: Runner = (cmd, args) =>
  new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, maxBuffer: 1 << 20 }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as NodeJS.ErrnoException).code === 'number' ? ((err as unknown as { code: number }).code) : 1) : 0;
      resolve({ code, stdout: String(stdout), stderr: String(stderr) });
    });
  });

const UNINSTALL_KEY = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\abap-adt-mcp';

export function binDir(home = os.homedir()): string {
  return path.join(home, '.abap-adt-mcp', 'bin');
}

const exeName = (platform: NodeJS.Platform) => (platform === 'win32' ? 'abap-adt-mcp.exe' : 'abap-adt-mcp');
// PowerShell also reads the typographic quotes U+2018 to U+201B as single quotes.
const psq = (s: string) => `'${s.replace(/['\u2018\u2019\u201A\u201B]/g, (q) => q + q)}'`;

// ---- Windows (pure script builders) ----

export function windowsVbs(exe: string): string {
  return `CreateObject("WScript.Shell").Run """${exe}"" ui --exit-when-closed", 0, False\r\n`;
}

const PS_FOLDERS = `@([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))`;

export function windowsInstallScript(exe: string, vbs: string, wscript = path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe'), ico = exe): string {
  return [
    `$ErrorActionPreference = 'Stop'`,
    `$exe = ${psq(exe)}`,
    `$vbs = ${psq(vbs)}`,
    `$icon = ${psq(ico)}`,
    `$wsh = New-Object -ComObject WScript.Shell`,
    `foreach ($dir in ${PS_FOLDERS}) {`,
    `  $lnk = Join-Path $dir ${psq(SHORTCUT_NAME + '.lnk')}`,
    `  $s = $wsh.CreateShortcut($lnk)`,
    `  $s.TargetPath = ${psq(wscript)}`,
    `  $s.Arguments = '"' + $vbs + '"'`,
    `  $s.IconLocation = $icon + ',0'`,
    `  $s.Description = ${psq(SHORTCUT_NAME)}`,
    `  $s.Save()`,
    `  Write-Output $lnk`,
    `}`,
    `$k = ${psq(UNINSTALL_KEY)}`,
    `New-Item -Path $k -Force | Out-Null`,
    `Set-ItemProperty -Path $k -Name DisplayName -Value ${psq(SHORTCUT_NAME)}`,
    `Set-ItemProperty -Path $k -Name DisplayIcon -Value $icon`,
    `Set-ItemProperty -Path $k -Name Publisher -Value 'Willian Saez'`,
    `Set-ItemProperty -Path $k -Name UninstallString -Value ('"' + $exe + '" uninstall')`,
    `Set-ItemProperty -Path $k -Name NoModify -Value 1 -Type DWord`,
    `Set-ItemProperty -Path $k -Name NoRepair -Value 1 -Type DWord`,
    `Write-Output $k`,
  ].join('\n');
}

export function windowsUninstallScript(): string {
  return [
    `$ErrorActionPreference = 'Stop'`,
    `foreach ($dir in ${PS_FOLDERS}) {`,
    `  $lnk = Join-Path $dir ${psq(SHORTCUT_NAME + '.lnk')}`,
    `  if (Test-Path -LiteralPath $lnk) { Remove-Item -LiteralPath $lnk -Force; Write-Output $lnk }`,
    `}`,
    `$k = ${psq(UNINSTALL_KEY)}`,
    `if (Test-Path -LiteralPath $k) { Remove-Item -LiteralPath $k -Recurse -Force; Write-Output $k }`,
  ].join('\n');
}

const psArgs = (script: string) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script];
const lines = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

// ---- macOS (pure builders) ----

export function macInfoPlist(icon = true, native = false): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>${SHORTCUT_NAME}</string>
  <key>CFBundleDisplayName</key><string>${SHORTCUT_NAME}</string>
  <key>CFBundleIdentifier</key><string>io.github.williansaez.abap-adt-mcp.launcher</string>
  <key>CFBundleExecutable</key><string>launcher</string>
${icon ? '  <key>CFBundleIconFile</key><string>icon</string>\n' : ''}  <key>CFBundlePackageType</key><string>APPL</string>
${native
    ? `  <key>NSHighResolutionCapable</key><true/>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
`
    : '  <key>LSUIElement</key><true/>\n'}</dict>
</plist>
`;
}

export function macLauncherScript(exe: string): string {
  return `#!/bin/sh\nexec "${exe.replace(/(["\\$`])/g, '\\$1')}" ui --exit-when-closed >/dev/null 2>&1\n`;
}

// ---- file helpers ----

const exists = (p: string) => { try { fs.lstatSync(p); return true; } catch { return false; } };
const rmIf = (p: string, out: string[]) => { if (exists(p)) { fs.rmSync(p, { recursive: true, force: true }); out.push(p); } };

function sameFile(a: string, b: string): boolean {
  try { return fs.realpathSync(a) === fs.realpathSync(b); } catch { return path.resolve(a) === path.resolve(b); }
}

function copyExe(exePath: string, target: string, platform: NodeJS.Platform): void {
  if (sameFile(exePath, target)) return;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.new`;
  fs.copyFileSync(exePath, tmp);
  if (platform === 'win32' && exists(target)) {
    // a running .exe can be renamed but not overwritten
    fs.rmSync(`${target}.old`, { force: true });
    fs.renameSync(target, `${target}.old`);
  }
  fs.renameSync(tmp, target);
  if (platform === 'darwin') fs.chmodSync(target, 0o755);
}

function unsupported(platform: NodeJS.Platform): never {
  throw new Error(`Shortcuts are not supported on ${platform}. Run the server with "abap-adt-mcp ui" from a terminal.`);
}

const macApp = (home: string) => path.join(home, 'Applications', `${SHORTCUT_NAME}.app`);
const macAlias = (home: string) => path.join(home, 'Desktop', SHORTCUT_NAME);

// ---- public API ----

export async function installShortcuts(exePath: string, opts: ShortcutOpts = {}): Promise<string[]> {
  const { home = os.homedir(), platform = process.platform, run = defaultRun, icon = defaultIcon } = opts;
  if (platform !== 'win32' && platform !== 'darwin') unsupported(platform);
  const bin = binDir(home);
  const exe = path.join(bin, exeName(platform));
  copyExe(exePath, exe, platform);
  const created: string[] = [exe];

  if (platform === 'win32') {
    const vbs = path.join(bin, 'launch.vbs');
    fs.writeFileSync(vbs, windowsVbs(exe));
    created.push(vbs);
    const ico = path.join(bin, 'icon.ico');
    const hasIco = writeIcon(icon, 'icon.ico', ico);
    if (hasIco) created.push(ico);
    const r = await run('powershell.exe', psArgs(windowsInstallScript(exe, vbs, undefined, hasIco ? ico : exe)));
    if (r.code !== 0) throw new Error(`PowerShell failed (${r.code}): ${r.stderr.trim() || r.stdout.trim()}`);
    created.push(...lines(r.stdout));
    return created;
  }

  const app = macApp(home);
  const launcher = path.join(app, 'Contents', 'MacOS', 'launcher');
  fs.mkdirSync(path.dirname(launcher), { recursive: true });
  const hasIcns = writeIcon(icon, 'icon.icns', path.join(app, 'Contents', 'Resources', 'icon.icns'));
  // The native launcher gives the console a window and a Dock icon of its own; without it the shell script opens a browser window.
  const native = writeIcon(icon, 'launcher', launcher);
  fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'), macInfoPlist(hasIcns, native));
  if (!native) fs.writeFileSync(launcher, macLauncherScript(exe));
  fs.chmodSync(launcher, 0o755);
  created.push(app);

  const alias = macAlias(home);
  const desktop = path.dirname(alias);
  fs.mkdirSync(desktop, { recursive: true });
  rmIf(alias, []);
  const script = `tell application "Finder" to make alias file to POSIX file ${JSON.stringify(app)} at POSIX file ${JSON.stringify(desktop)} with properties {name:${JSON.stringify(SHORTCUT_NAME)}}`;
  const r = await run('osascript', ['-e', script]).catch(() => ({ code: 1, stdout: '', stderr: '' }));
  if (r.code !== 0 || !exists(alias)) {
    // no Finder automation permission: a symlink is enough to launch the app
    rmIf(alias, []);
    fs.symlinkSync(app, alias);
  }
  created.push(alias);

  fs.utimesSync(app, new Date(), new Date());
  await run('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-f', app]).catch(() => undefined);
  return created;
}

export async function uninstallShortcuts(opts: ShortcutOpts = {}): Promise<string[]> {
  const { home = os.homedir(), platform = process.platform, run = defaultRun } = opts;
  if (platform !== 'win32' && platform !== 'darwin') unsupported(platform);
  const removed: string[] = [];
  if (platform === 'win32') {
    const r = await run('powershell.exe', psArgs(windowsUninstallScript()));
    if (r.code !== 0) throw new Error(`PowerShell failed (${r.code}): ${r.stderr.trim() || r.stdout.trim()}`);
    removed.push(...lines(r.stdout));
    rmIf(path.join(binDir(home), 'launch.vbs'), removed);
    rmIf(path.join(binDir(home), 'icon.ico'), removed);
  } else {
    rmIf(macAlias(home), removed);
    rmIf(macApp(home), removed);
  }
  return removed;
}
