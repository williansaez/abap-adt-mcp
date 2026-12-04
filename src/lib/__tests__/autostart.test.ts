import fs from 'fs';
import os from 'os';
import path from 'path';
import { autostartState, setAutostart, macAgentPath, macLauncherPath, macAgentPlist, windowsStartupVbs } from '../autostart';
import { Runner } from '../shortcuts';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'adtauto-'));
const touch = (f: string) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'); };

describe('start with the computer', () => {
  it('is not offered without the installed application', async () => {
    const home = tmp();
    expect(await autostartState({ home, platform: 'darwin' })).toEqual({ supported: false, on: false });
    expect(await autostartState({ home, platform: 'linux' })).toEqual({ supported: false, on: false });
    await expect(setAutostart(true, { home, platform: 'darwin' })).rejects.toThrow(/installed application/);
  });

  it('macOS: writes and removes a LaunchAgent that starts the app in the background', async () => {
    const home = tmp();
    touch(macLauncherPath(home));
    expect(await autostartState({ home, platform: 'darwin' })).toEqual({ supported: true, on: false });
    expect(await setAutostart(true, { home, platform: 'darwin' })).toEqual({ supported: true, on: true });
    const plist = fs.readFileSync(macAgentPath(home), 'utf8');
    expect(plist).toContain(`<string>${macLauncherPath(home)}</string><string>--background</string>`);
    expect(plist).toContain('<key>RunAtLoad</key><true/>');
    expect(await autostartState({ home, platform: 'darwin' })).toEqual({ supported: true, on: true });
    await setAutostart(false, { home, platform: 'darwin' });
    expect(fs.existsSync(macAgentPath(home))).toBe(false);
    expect(macAgentPlist('/a&b/launcher')).toContain('/a&amp;b/launcher');
  });

  it('Windows: adds and deletes the Run value that starts the tray without the window', async () => {
    const home = tmp();
    touch(windowsStartupVbs(home));
    const calls: string[][] = [];
    let present = false;
    const run: Runner = async (cmd, args) => {
      calls.push([cmd, ...args]);
      if (args[0] === 'query') return { code: present ? 0 : 1, stdout: '', stderr: '' };
      present = args[0] === 'add';
      return { code: 0, stdout: '', stderr: '' };
    };
    expect(await autostartState({ home, platform: 'win32', run })).toEqual({ supported: true, on: false });
    await setAutostart(true, { home, platform: 'win32', run });
    const add = calls.find((c) => c[1] === 'add')!;
    expect(add).toEqual(expect.arrayContaining(['reg.exe', 'ABAP ADT MCP', 'REG_SZ', `wscript.exe "${windowsStartupVbs(home)}"`]));
    expect(await autostartState({ home, platform: 'win32', run })).toEqual({ supported: true, on: true });
    await setAutostart(false, { home, platform: 'win32', run });
    expect(calls.some((c) => c[1] === 'delete')).toBe(true);
  });

  it('macOS: the application that started the server is the one that starts with the computer', async () => {
    const home = tmp();
    const launcher = path.join(home, 'Somewhere', 'ABAP ADT MCP.app', 'Contents', 'MacOS', 'launcher');
    touch(launcher);
    const argv = ['exe', 'ui', '--native', '--app', launcher];
    expect(await autostartState({ home, platform: 'darwin', argv })).toEqual({ supported: true, on: false });
    await setAutostart(true, { home, platform: 'darwin', argv });
    expect(fs.readFileSync(macAgentPath(home), 'utf8')).toContain(`<string>${launcher}</string>`);
  });
});
