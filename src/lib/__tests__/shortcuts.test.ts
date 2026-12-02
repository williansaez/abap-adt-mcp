import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  relaunchInstalled,
  uninstallApp, closeConsoleWindow, windowsUninstallScript,
  binDir, installShortcuts, uninstallShortcuts, windowsInstallScript, windowsVbs, windowsTrayScript, WINDOW_TITLES, macInfoPlist, macLauncherScript, Runner,
} from '../shortcuts';

function tmpHome(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'adtshort-'));
}

function fakeRun(onCall?: (cmd: string, args: string[]) => void): { run: Runner; calls: string[][] } {
  const calls: string[][] = [];
  const run: Runner = async (cmd, args) => {
    calls.push([cmd, ...args]);
    onCall?.(cmd, args);
    return { code: 0, stdout: '', stderr: '' };
  };
  return { run, calls };
}

describe('windows builders', () => {
  it('quotes a path with a space and a single quote in the PowerShell script', () => {
    const s = windowsInstallScript("C:\\Users\\O'Brien\\My Apps\\abap-adt-mcp.exe", "C:\\Users\\O'Brien\\My Apps\\launch.vbs", 'C:\\Windows\\System32\\wscript.exe');
    expect(s).toContain("$exe = 'C:\\Users\\O''Brien\\My Apps\\abap-adt-mcp.exe'");
    expect(s).toContain("$vbs = 'C:\\Users\\O''Brien\\My Apps\\launch.vbs'");
    expect(s).toContain("GetFolderPath('Desktop')");
    expect(s).toContain("GetFolderPath('Programs')");
    expect(s).toContain("$s.TargetPath = 'C:\\Windows\\System32\\wscript.exe'");
    expect(s).toContain('NoModify');
  });

  it('doubles the quotes around the exe in the vbs line', () => {
    expect(windowsVbs('C:\\My Apps\\abap-adt-mcp.exe')).toBe(
      'CreateObject("WScript.Shell").Run """C:\\My Apps\\abap-adt-mcp.exe"" ui --exit-when-closed", 0, False\r\n',
    );
  });
});

describe('windows tray', () => {
  it('the shortcut starts the tray script hidden, and the script quotes its paths', () => {
    expect(windowsVbs('C:\\a b\\e.exe', 'C:\\a b\\tray.ps1')).toBe(
      'CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\\a b\\tray.ps1""", 0, False\r\n',
    );
    const s = windowsTrayScript("C:\\O'Brien\\abap-adt-mcp.exe", 'C:\\x\\icon.ico', 'C:\\x\\console.lock');
    expect(s).toContain("$exe = 'C:\\O''Brien\\abap-adt-mcp.exe'");
    expect(s).toContain("$lock = 'C:\\x\\console.lock'");
    expect(s).toContain("'Local\\abap-adt-mcp-tray'");
    expect(s).toContain("-ArgumentList $startArgs -WindowStyle Hidden -PassThru"); // no --exit-when-closed: closing the window keeps it running
    expect(s).toContain("@('ui', '--no-window')"); // started with the computer: no window
    expect(windowsVbs('C:\\e.exe', 'C:\\tray.ps1', true)).toContain('tray.ps1"" -Background"');
    expect(s).not.toContain('--exit-when-closed');
    // One window: the tray brings the open console to the front before it starts another.
    // The open window is found by its title; a refused activation must not open a second one.
    expect(s).toContain("foreach ($title in 'ABAP ADT MCP console', 'Console ABAP ADT MCP') {");
    expect(s).toContain('$h = $win::FindWindow([NullString]::Value, $title)');
    expect(s).not.toContain('AppActivate');
    expect(s).toContain('if (-not $created) { if (-not $Background) { & $open }; exit }');
    expect(s.endsWith('[System.Windows.Forms.Application]::Run()\r\n')).toBe(true);
  });
});

describe('mac builders', () => {
  it('builds the plist and launcher', () => {
    const p = macInfoPlist();
    expect(p).toContain('<key>LSUIElement</key><true/>');
    expect(p).toContain('io.github.williansaez.abap-adt-mcp.launcher');
    expect(p).toContain('<key>CFBundleIconFile</key><string>icon</string>');
    expect(macInfoPlist(false)).not.toContain('CFBundleIconFile');
    expect(macLauncherScript('/a b/abap-adt-mcp')).toBe('#!/bin/sh\nexec "/a b/abap-adt-mcp" ui --exit-when-closed >/dev/null 2>&1\n');
  });
});

describe('installShortcuts on mac (temp home, fake runner)', () => {
  it('copies the exe, writes the app, asks Finder for the alias and uninstall removes it', async () => {
    const home = tmpHome();
    const src = path.join(home, 'download', 'abap-adt-mcp');
    fs.mkdirSync(path.dirname(src), { recursive: true });
    fs.writeFileSync(src, 'binary');
    const alias = path.join(home, 'Desktop', 'ABAP ADT MCP');
    const { run, calls } = fakeRun((cmd) => { if (cmd === 'osascript') fs.mkdirSync(alias, { recursive: true }); });

    const created = await installShortcuts(src, { home, platform: 'darwin', run });

    const app = path.join(home, 'Applications', 'ABAP ADT MCP.app');
    expect(fs.readFileSync(path.join(binDir(home), 'abap-adt-mcp'), 'utf8')).toBe('binary');
    expect(fs.readFileSync(path.join(app, 'Contents', 'Info.plist'), 'utf8')).toContain('CFBundleExecutable');
    const launcher = path.join(app, 'Contents', 'MacOS', 'launcher');
    expect(fs.statSync(launcher).mode & 0o111).toBeTruthy();
    expect(fs.readFileSync(launcher, 'utf8')).toContain(`exec "${path.join(binDir(home), 'abap-adt-mcp')}" ui --exit-when-closed`);
    expect(calls.some((c) => c[0] === 'osascript')).toBe(true);
    expect(created).toEqual(expect.arrayContaining([app, alias]));

    const removed = await uninstallShortcuts({ home, platform: 'darwin', run });
    expect(removed).toEqual(expect.arrayContaining([app, alias]));
    expect(fs.existsSync(app)).toBe(false);
    expect(fs.existsSync(alias)).toBe(false);
    expect(fs.existsSync(path.join(binDir(home), 'abap-adt-mcp'))).toBe(true);
  });

  it('falls back to a symlink when osascript fails', async () => {
    const home = tmpHome();
    const src = path.join(home, 'x');
    fs.writeFileSync(src, 'b');
    const run: Runner = async (cmd) => ({ code: cmd === 'osascript' ? 1 : 0, stdout: '', stderr: '' });
    await installShortcuts(src, { home, platform: 'darwin', run });
    const alias = path.join(home, 'Desktop', 'ABAP ADT MCP');
    expect(fs.lstatSync(alias).isSymbolicLink()).toBe(true);
  });

  it('does not copy when installing from the bin path itself', async () => {
    const home = tmpHome();
    const exe = path.join(binDir(home), 'abap-adt-mcp');
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, 'same');
    const { run } = fakeRun();
    await installShortcuts(exe, { home, platform: 'darwin', run });
    expect(fs.readFileSync(exe, 'utf8')).toBe('same');
    expect(fs.existsSync(`${exe}.new`)).toBe(false);
  });
});

describe('installShortcuts on windows (fake runner)', () => {
  it('writes the vbs, runs PowerShell once and returns what it printed', async () => {
    const home = tmpHome();
    const src = path.join(home, 'dl.exe');
    fs.writeFileSync(src, 'new');
    const exe = path.join(binDir(home), 'abap-adt-mcp.exe');
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, 'old');
    const calls: string[][] = [];
    const run: Runner = async (cmd, args) => { calls.push([cmd, ...args]); return { code: 0, stdout: 'C:\\D\\a.lnk\r\nC:\\P\\a.lnk\r\n', stderr: '' }; };

    const created = await installShortcuts(src, { home, platform: 'win32', run });

    expect(calls).toHaveLength(1);
    expect(calls[0].slice(0, 6)).toEqual(['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command']);
    expect(fs.readFileSync(exe, 'utf8')).toBe('new');
    expect(fs.readFileSync(`${exe}.old`, 'utf8')).toBe('old');
    expect(fs.readFileSync(path.join(binDir(home), 'launch.vbs'), 'utf8')).toContain('tray.ps1');
    const tray = fs.readFileSync(path.join(binDir(home), 'tray.ps1'), 'utf8');
    expect(tray).toContain('System.Windows.Forms.NotifyIcon');
    expect(tray).toContain("'Abrir console'");
    expect(tray).toContain("'Quit ABAP ADT MCP'");
    expect(created).toEqual(expect.arrayContaining(['C:\\D\\a.lnk', 'C:\\P\\a.lnk']));
  });
});

it('throws on linux', async () => {
  await expect(installShortcuts('/x', { platform: 'linux' })).rejects.toThrow(/not supported/);
});

describe('application icon', () => {
  const icon = (name: string) => Buffer.from('ICON:' + name);
  const assets = path.join(__dirname, '..', '..', '..', 'assets');

  it('ships icon files with the right headers and an embedded SVG equal to the file', () => {
    expect(fs.readFileSync(path.join(assets, 'icon.ico')).subarray(0, 4)).toEqual(Buffer.from([0, 0, 1, 0]));
    expect(fs.readFileSync(path.join(assets, 'icon.icns')).subarray(0, 4).toString('ascii')).toBe('icns');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    expect(require('../appIcon').APP_ICON_SVG).toBe(fs.readFileSync(path.join(assets, 'icon.svg'), 'utf8'));
  });

  it('macOS: puts the icns in the app and names it in Info.plist', async () => {
    const home = tmpHome();
    const exe = path.join(home, 'src-exe');
    fs.writeFileSync(exe, 'x');
    await installShortcuts(exe, { home, platform: 'darwin', run: fakeRun().run, icon });
    const app = path.join(home, 'Applications', 'ABAP ADT MCP.app', 'Contents');
    expect(fs.readFileSync(path.join(app, 'Resources', 'icon.icns'), 'utf8')).toBe('ICON:icon.icns');
    expect(fs.readFileSync(path.join(app, 'Info.plist'), 'utf8')).toContain('<key>CFBundleIconFile</key><string>icon</string>');
  });

  it('macInfoPlist: native drops LSUIElement and allows local networking', () => {
    expect(macInfoPlist(true, true)).not.toContain('LSUIElement');
    expect(macInfoPlist(true, true)).toContain('NSAllowsLocalNetworking');
    expect(macInfoPlist()).toContain('LSUIElement');
  });

  it('macOS: installs the native launcher and a plist without LSUIElement', async () => {
    const home = tmpHome();
    const exe = path.join(home, 'src-exe');
    fs.writeFileSync(exe, 'x');
    await installShortcuts(exe, { home, platform: 'darwin', run: fakeRun().run, icon });
    const app = path.join(home, 'Applications', 'ABAP ADT MCP.app', 'Contents');
    const launcher = path.join(app, 'MacOS', 'launcher');
    expect(fs.readFileSync(launcher, 'utf8')).toBe('ICON:launcher');
    expect(fs.statSync(launcher).mode & 0o755).toBe(0o755);
    expect(fs.readFileSync(path.join(app, 'Info.plist'), 'utf8')).not.toContain('LSUIElement');
  });

  it('macOS: falls back to the shell script when the native launcher cannot be read', async () => {
    const home = tmpHome();
    const exe = path.join(home, 'src-exe');
    fs.writeFileSync(exe, 'x');
    const noLauncher = (name: string) => { if (name === 'launcher') throw new Error('no launcher'); return icon(name); };
    await installShortcuts(exe, { home, platform: 'darwin', run: fakeRun().run, icon: noLauncher });
    const app = path.join(home, 'Applications', 'ABAP ADT MCP.app', 'Contents');
    expect(fs.readFileSync(path.join(app, 'MacOS', 'launcher'), 'utf8').startsWith('#!/bin/sh')).toBe(true);
    expect(fs.readFileSync(path.join(app, 'Info.plist'), 'utf8')).toContain('LSUIElement');
  });

  it('Windows: the shortcut and the uninstall entry point at the ico, and uninstall removes it', async () => {
    const home = tmpHome();
    const exe = path.join(home, 'src-exe');
    fs.writeFileSync(exe, 'x');
    const { run, calls } = fakeRun();
    await installShortcuts(exe, { home, platform: 'win32', run, icon });
    const ico = path.join(binDir(home), 'icon.ico');
    expect(fs.readFileSync(ico, 'utf8')).toBe('ICON:icon.ico');
    const script = calls[0][calls[0].length - 1];
    expect(script).toContain(`$icon = '${ico}'`);
    expect(script).toContain("$s.IconLocation = $icon + ',0'");
    expect(script).toContain('-Name DisplayIcon -Value $icon');
    await uninstallShortcuts({ home, platform: 'win32', run });
    expect(fs.existsSync(ico)).toBe(false);
  });

  it('still installs when the icon cannot be read', async () => {
    const boom = () => { throw new Error('no icon'); };
    const mac = tmpHome();
    fs.writeFileSync(path.join(mac, 'e'), 'x');
    await installShortcuts(path.join(mac, 'e'), { home: mac, platform: 'darwin', run: fakeRun().run, icon: boom });
    expect(fs.readFileSync(path.join(mac, 'Applications', 'ABAP ADT MCP.app', 'Contents', 'Info.plist'), 'utf8')).not.toContain('CFBundleIconFile');
    const win = tmpHome();
    fs.writeFileSync(path.join(win, 'e'), 'x');
    const { run, calls } = fakeRun();
    await installShortcuts(path.join(win, 'e'), { home: win, platform: 'win32', run, icon: boom });
    expect(calls[0][calls[0].length - 1]).toContain(`$icon = '${path.join(binDir(win), 'abap-adt-mcp.exe')}'`);
  });

  it('the downloaded application states its version in Info.plist', () => {
    const p = macInfoPlist(true, true, '3.0.0');
    expect(p).toContain('<key>CFBundleShortVersionString</key><string>3.0.0</string>');
    expect(macInfoPlist()).not.toContain('CFBundleShortVersionString');
  });

  it('the window titles the tray looks for are the titles of the page', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { MESSAGES } = require('../../console/i18n');
    expect(WINDOW_TITLES.sort()).toEqual(Object.values(MESSAGES).map((m: any) => m.title).sort());
  });
});

describe('relaunchInstalled', () => {
  it('Windows hands over to the installed launcher; elsewhere, or with nothing installed, it does not', () => {
    const calls: Array<[string, string[]]> = [];
    const start = (cmd: string, args: string[]) => { calls.push([cmd, args]); };
    expect(relaunchInstalled({ home: '/h', platform: 'darwin', exists: () => true, start })).toBe(false);
    expect(relaunchInstalled({ home: '/h', platform: 'win32', exists: () => false, start })).toBe(false);
    expect(calls).toEqual([]);
    expect(relaunchInstalled({ home: '/h', platform: 'win32', exists: () => true, start })).toBe(true);
    expect(calls[0][0]).toMatch(/wscript\.exe$/);
    expect(calls[0][1]).toEqual([path.join('/h', '.abap-adt-mcp', 'bin', 'launch.vbs')]);
    expect(relaunchInstalled({ home: '/h', platform: 'win32', exists: () => true, start: () => { throw new Error('no'); } })).toBe(false);
  });
});

describe('uninstallApp', () => {
  it('Windows: removes what was installed and leaves a helper that deletes the program once it has ended', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'unapp-'));
    const started: Array<[string, string[]]> = [];
    const run: Runner = async () => ({ code: 0, stdout: '', stderr: '' });
    const gone = await uninstallApp({ home, platform: 'win32', run, start: (c, a) => { started.push([c, a]); } });
    const exe = path.join(home, '.abap-adt-mcp', 'bin', 'abap-adt-mcp.exe');
    expect(gone).toContain(exe);
    expect(started).toHaveLength(1);
    expect(started[0][0]).toBe('cmd.exe');
    expect(started[0][1].join(' ')).toContain(`del /f /q "${exe}" "${exe}.old"`);
    // No fixed wait: it tries until the program has ended, then stops.
    expect(started[0][1].join(' ')).toContain(`if not exist "${exe}" exit`);
    started.length = 0;
    await uninstallApp({ home, platform: 'darwin', run, start: (c, a) => { started.push([c, a]); } });
    expect(started).toEqual([]);
  });
});

describe('closeConsoleWindow', () => {
  it('Windows: closes the window by its title in both languages; elsewhere does nothing', async () => {
    const { run, calls } = fakeRun();
    await closeConsoleWindow({ platform: 'win32', run });
    const script = calls[0].join(' ');
    for (const title of WINDOW_TITLES) expect(script).toContain(`'${title}'`);
    expect(script).toContain('FindWindow([NullString]::Value, $title)');
    await closeConsoleWindow({ platform: 'darwin', run });
    expect(calls).toHaveLength(1);
  });

  it('the uninstall tells Explorer that the shortcut went, so no icon stays on the Desktop', () => {
    expect(windowsUninstallScript()).toContain('SHChangeNotify(0x0004, 0x0005, $lnk');
  });
});
