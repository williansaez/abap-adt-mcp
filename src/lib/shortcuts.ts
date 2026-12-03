import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile, spawn } from 'child_process';

export const SHORTCUT_NAME = 'ABAP ADT MCP';

export type Runner = (cmd: string, args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>;
export type IconName = 'icon.icns' | 'icon.ico' | 'launcher';
export type IconReader = (name: IconName) => Buffer;
export interface ShortcutOpts { home?: string; platform?: NodeJS.Platform; run?: Runner; icon?: IconReader }

// The single executable carries the icons as SEA assets; the npm package has them in assets/ next to dist/.
export const defaultIcon: IconReader = (name) =>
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

export const defaultRun: Runner = (cmd, args) =>
  new Promise((resolve) => {
    // Windows starts a .cmd or .bat only through the shell (Node refuses it otherwise, EINVAL): claude.cmd of an npm install.
    // shortcut: arguments are only wrapped in quotes, enough for paths and plain words; a value with " or % needs real escaping.
    const shell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd);
    const q = (v: string) => (shell ? `"${v}"` : v);
    execFile(q(cmd), args.map(q), { windowsHide: true, maxBuffer: 1 << 20, shell }, (err, stdout, stderr) => {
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

/** What the shortcut runs, with no console window: the tray script when there is one, else the console itself. */
export function windowsVbs(exe: string, tray?: string, background = false): string {
  const cmd = tray
    ? `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""${tray}""${background ? ' -Background' : ''}`
    : `""${exe}"" ui --exit-when-closed`;
  return `CreateObject("WScript.Shell").Run "${cmd}", 0, False\r\n`;
}

/**
 * The notification area icon (PowerShell 5.1, Windows Forms): it starts the console, stays when the
 * window is closed, and offers Open console and Quit. One per user (a mutex); a second start only
 * opens the window. When the console it watches ends because an update replaced it, it follows the new one.
 */
/** The title of the console window in each language of the page (console/i18n.ts, key `title`). */
export const WINDOW_TITLES = ['ABAP ADT MCP console', 'Console ABAP ADT MCP'];

export function windowsTrayScript(exe: string, ico: string, lock: string): string {
  return [
    `param([switch]$Background) # at sign-in: the icon without the console window`,
    `$ErrorActionPreference = 'Stop'`,
    `Add-Type -AssemblyName System.Windows.Forms, System.Drawing`,
    `$exe = ${psq(exe)}`,
    `$ico = ${psq(ico)}`,
    `$lock = ${psq(lock)}`,
    `$pt = (Get-Culture).Name -like 'pt*'`,
    `$created = $false`,
    `$mutex = New-Object System.Threading.Mutex($true, 'Local\\abap-adt-mcp-tray', [ref]$created)`,
    `# One window: the open console comes to the front; a new one starts only when there is none.`,
    `# The window is looked up by its title: asking Windows to activate it can be refused while the window exists,`,
    `# and a second window would open. 9 = SW_RESTORE.`,
    `$win = Add-Type -Name Win -Namespace AbapAdtMcp -PassThru -MemberDefinition '[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);'`,
    `$open = {`,
    `  foreach ($title in ${WINDOW_TITLES.map(psq).join(', ')}) {`,
    `    $h = $win::FindWindow([NullString]::Value, $title)`,
    `    if ($h -ne [IntPtr]::Zero) {`,
    `      if ($win::IsIconic($h)) { [void]$win::ShowWindow($h, 9) }`,
    `      [void]$win::SetForegroundWindow($h)`,
    `      return`,
    `    }`,
    `  }`,
    `  Start-Process -FilePath $exe -ArgumentList 'ui' -WindowStyle Hidden`,
    `}`,
    `if (-not $created) { if (-not $Background) { & $open }; exit }`,
    `$startArgs = if ($Background) { @('ui', '--no-window') } else { @('ui') }`,
    `$script:server = Start-Process -FilePath $exe -ArgumentList $startArgs -WindowStyle Hidden -PassThru`,
    `$n = New-Object System.Windows.Forms.NotifyIcon`,
    `# The size the notification area draws: without it Windows takes the 32 px image and shrinks it.`,
    `$n.Icon = if (Test-Path -LiteralPath $ico) { New-Object System.Drawing.Icon($ico, [System.Windows.Forms.SystemInformation]::SmallIconSize) } else { [System.Drawing.Icon]::ExtractAssociatedIcon($exe) }`,
    `$n.Text = 'ABAP ADT MCP'`,
    `$n.Visible = $true`,
    `$quit = {`,
    `  $n.Visible = $false`,
    `  try { if ($script:server -and -not $script:server.HasExited) { $script:server.Kill() } } catch { }`,
    `  [System.Windows.Forms.Application]::Exit()`,
    `}`,
    `$menu = New-Object System.Windows.Forms.ContextMenuStrip`,
    `$menu.Items.Add($(if ($pt) { 'Abrir console' } else { 'Open console' })).add_Click($open)`,
    `$menu.Items.Add($(if ($pt) { 'Encerrar ABAP ADT MCP' } else { 'Quit ABAP ADT MCP' })).add_Click($quit)`,
    `$n.ContextMenuStrip = $menu`,
    `$n.add_MouseClick({ param($s, $e) if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) { & $open } })`,
    `$timer = New-Object System.Windows.Forms.Timer`,
    `$timer.Interval = 2000`,
    `$timer.add_Tick({`,
    `  if ($script:server -and -not $script:server.HasExited) { return }`,
    `  # The console ended. If another one answers the lock (an update took over), watch that one; else leave.`,
    `  $next = $null`,
    `  try { $next = Get-Process -Id ((Get-Content -Raw -LiteralPath $lock | ConvertFrom-Json).pid) -ErrorAction Stop } catch { }`,
    `  if ($next) { $script:server = $next } else { & $quit }`,
    `})`,
    `$timer.Start()`,
    `[System.Windows.Forms.Application]::Run()`,
  ].join('\r\n') + '\r\n';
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
    // Explorer is told what went: on a Desktop kept in OneDrive the icon otherwise stays until a refresh.
    // 0x0004 = SHCNE_DELETE, 0x1000 = SHCNE_UPDATEDIR, 0x0005 = SHCNF_PATHW.
    `$sh = $null`,
    `try { $sh = Add-Type -Name Shell -Namespace AbapAdtMcp -PassThru -MemberDefinition '[DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern void SHChangeNotify(int e, uint f, string a, IntPtr b);' } catch { }`,
    `foreach ($dir in ${PS_FOLDERS}) {`,
    `  $lnk = Join-Path $dir ${psq(SHORTCUT_NAME + '.lnk')}`,
    `  if (Test-Path -LiteralPath $lnk) { Remove-Item -LiteralPath $lnk -Force; Write-Output $lnk }`,
    `  if ($sh) { $sh::SHChangeNotify(0x0004, 0x0005, $lnk, [IntPtr]::Zero); $sh::SHChangeNotify(0x1000, 0x0005, $dir, [IntPtr]::Zero) }`,
    `}`,
    `$k = ${psq(UNINSTALL_KEY)}`,
    `if (Test-Path -LiteralPath $k) { Remove-Item -LiteralPath $k -Recurse -Force; Write-Output $k }`,
    // Only when it is there: removing a value that does not exist would end the script with an error code.
    `$run = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'`,
    `if (Get-ItemProperty -Path $run -Name ${psq(SHORTCUT_NAME)} -ErrorAction SilentlyContinue) { Remove-ItemProperty -Path $run -Name ${psq(SHORTCUT_NAME)} }`,
    // The exit code of powershell -Command follows the last statement; a quiet lookup miss above must not fail the uninstall.
    `exit 0`,
  ].join('\n');
}

/** Closes the console window by its title: it belongs to the browser, and a page the browser opened cannot close itself. */
export function windowsCloseWindowScript(): string {
  return [
    `$w = Add-Type -Name Win -Namespace AbapAdtMcp -PassThru -MemberDefinition '[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);'`,
    `foreach ($title in ${WINDOW_TITLES.map(psq).join(', ')}) {`,
    // [NullString]: a plain $null would reach FindWindow as an empty class name and find nothing. 0x0010 = WM_CLOSE.
    `  $h = $w::FindWindow([NullString]::Value, $title)`,
    `  if ($h -ne [IntPtr]::Zero) { [void]$w::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) }`,
    `}`,
    `exit 0`,
  ].join('\n');
}

/** Windows: closes the console window. Never fails: a window left open is not worth an error. */
export async function closeConsoleWindow(opts: ShortcutOpts = {}): Promise<void> {
  const { platform = process.platform, run = defaultRun } = opts;
  if (platform === 'win32') await run('powershell.exe', psArgs(windowsCloseWindowScript())).catch(() => undefined);
}

const psArgs = (script: string) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script];
const lines = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

// ---- macOS (pure builders) ----

export function macInfoPlist(icon = true, native = false, version?: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>${SHORTCUT_NAME}</string>
  <key>CFBundleDisplayName</key><string>${SHORTCUT_NAME}</string>
  <key>CFBundleIdentifier</key><string>io.github.williansaez.abap-adt-mcp.launcher</string>
  <key>CFBundleExecutable</key><string>launcher</string>
${icon ? '  <key>CFBundleIconFile</key><string>icon</string>\n' : ''}  <key>CFBundlePackageType</key><string>APPL</string>
${version ? `  <key>CFBundleShortVersionString</key><string>${version}</string>\n  <key>CFBundleVersion</key><string>${version}</string>\n` : ''}${native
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
    const ico = path.join(bin, 'icon.ico');
    const hasIco = writeIcon(icon, 'icon.ico', ico);
    if (hasIco) created.push(ico);
    const tray = path.join(bin, 'tray.ps1');
    fs.writeFileSync(tray, windowsTrayScript(exe, ico, path.join(home, '.abap-adt-mcp', 'console.lock')));
    created.push(tray);
    const vbs = path.join(bin, 'launch.vbs');
    fs.writeFileSync(vbs, windowsVbs(exe, tray));
    created.push(vbs);
    // What "start with the computer" runs (lib/autostart.ts): the same tray, without the window.
    const startup = path.join(bin, 'startup.vbs');
    fs.writeFileSync(startup, windowsVbs(exe, tray, true));
    created.push(startup);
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

/**
 * Windows has no "drag it to the trash": this takes the application off the computer. The shortcuts, the
 * notification area icon, the start with the computer and the entry in the installed applications go, and the
 * program file deletes itself once this process has ended. What the user made (systems, logs, sign-ins) stays.
 */
export async function uninstallApp(opts: ShortcutOpts & { start?: (cmd: string, args: string[]) => void } = {}): Promise<string[]> {
  const { home = os.homedir(), platform = process.platform } = opts;
  const removed = await uninstallShortcuts(opts);
  if (platform !== 'win32') return removed;
  const exe = path.join(binDir(home), exeName(platform));
  const start = opts.start ?? ((cmd: string, args: string[]) => { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref(); });
  // A running .exe cannot be deleted: a helper tries once a second until this process has ended, so the file
  // goes right after the window closes (ping is the wait that needs no console; it gives up after 30 tries).
  // cmd, not PowerShell: started detached, PowerShell has no console and does not run.
  start('cmd.exe', ['/d', '/s', '/c', `"for /l %i in (1,1,30) do (ping -n 2 127.0.0.1 >nul & del /f /q "${exe}" "${exe}.old" 2>nul & if not exist "${exe}" exit)"`]);
  return [...removed, exe];
}

/**
 * Windows: the downloaded program hands over to the copy installShortcuts just made, the way the Mac
 * application moves to Applications and opens again. The tools then keep the address of the installed
 * copy, not of a file in Downloads that may be deleted, and the console gets its notification area icon.
 * False when there is nothing to hand over to; the caller then carries on by itself.
 */
export function relaunchInstalled(opts: { home?: string; platform?: NodeJS.Platform; exists?: (p: string) => boolean; start?: (cmd: string, args: string[]) => void } = {}): boolean {
  const { home = os.homedir(), platform = process.platform, exists: has = fs.existsSync } = opts;
  const vbs = path.join(binDir(home), 'launch.vbs');
  if (platform !== 'win32' || !has(vbs)) return false;
  const start = opts.start ?? ((cmd: string, args: string[]) => { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref(); });
  try { start(path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe'), [vbs]); return true; } catch { return false; }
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
    rmIf(path.join(binDir(home), 'tray.ps1'), removed);
    rmIf(path.join(binDir(home), 'startup.vbs'), removed);
  } else {
    rmIf(macAlias(home), removed);
    rmIf(macApp(home), removed);
    rmIf(path.join(home, 'Library', 'LaunchAgents', 'io.github.williansaez.abap-adt-mcp.plist'), removed);
  }
  return removed;
}
