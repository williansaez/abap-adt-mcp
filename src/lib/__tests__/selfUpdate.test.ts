import { appPid, assetFor, autoUpdater, bundleOf, IDLE_BEFORE_UPDATE, newer, sumFor } from '../selfUpdate';

describe('selfUpdate', () => {
  it('names the release file of each computer, and none where the release has none', () => {
    expect(assetFor('darwin', 'arm64')).toBe('abap-adt-mcp-mac-arm64.dmg');
    expect(assetFor('darwin', 'x64')).toBe('abap-adt-mcp-mac-x64.dmg');
    expect(assetFor('win32', 'x64')).toBe('abap-adt-mcp-win-x64.zip');
    expect(assetFor('win32', 'arm64')).toBe('abap-adt-mcp-win-x64.zip'); // runs under emulation, as the setup program allows
    expect(assetFor('linux', 'x64')).toBeUndefined();
    expect(assetFor('win32', 'ia32')).toBeUndefined();
  });

  it('reads the hash of one file from SHA256SUMS, and nothing for a name it does not list', () => {
    const a = 'a'.repeat(64), b = 'B'.repeat(64);
    const sums = `${a}  abap-adt-mcp-mac-arm64.dmg\r\n${b} *abap-adt-mcp-win-x64.zip\n`;
    expect(sumFor(sums, 'abap-adt-mcp-mac-arm64.dmg')).toBe(a);
    expect(sumFor(sums, 'abap-adt-mcp-win-x64.zip')).toBe('b'.repeat(64));
    expect(sumFor(sums, 'abap-adt-mcp-mac-x64.dmg')).toBeUndefined();
    expect(sumFor('not a sum  abap-adt-mcp-mac-arm64.dmg', 'abap-adt-mcp-mac-arm64.dmg')).toBeUndefined();
  });

  it('compares versions by number', () => {
    expect(newer('v3.1.0', '3.0.1')).toBe(true);
    expect(newer('3.0.10', '3.0.9')).toBe(true);
    expect(newer('3.0.1', '3.0.1')).toBe(false);
    expect(newer('3.0.0', '3.0.1')).toBe(false);
  });

  it('finds the application bundle the program runs from', () => {
    expect(bundleOf('/Applications/ABAP ADT MCP.app/Contents/Resources/abap-adt-mcp')).toBe('/Applications/ABAP ADT MCP.app');
    expect(bundleOf('/Users/me/.abap-adt-mcp/bin/abap-adt-mcp')).toBeUndefined();
  });
});

describe('update by itself', () => {
  const MIN = 60_000, HOUR = 60 * MIN;
  const setup = () => {
    const w = { on: true, idle: 0, staged: undefined as string | undefined, calls: [] as string[], fetchFails: false, installFails: false };
    const tick = autoUpdater({
      on: () => w.on, idleMs: () => w.idle, staged: () => w.staged, log: () => undefined,
      fetch: async () => { w.calls.push('fetch'); if (w.fetchFails) throw new Error('offline'); w.staged = '9.0.0'; },
      install: async () => { w.calls.push('install'); w.staged = undefined; if (w.installFails) throw new Error('refused'); },
      restart: async () => { w.calls.push('restart'); },
    });
    return { w, tick };
  };

  it('installs a downloaded version in the application that keeps running, once nobody uses it, and only once', async () => {
    const { w, tick } = setup();
    await tick(HOUR);
    w.idle = IDLE_BEFORE_UPDATE - 1;
    await tick(HOUR + MIN);
    expect(w.calls).toEqual(['fetch']);
    w.idle = IDLE_BEFORE_UPDATE;
    await tick(HOUR + 2 * MIN);
    await tick(HOUR + 3 * MIN);
    expect(w.calls).toEqual(['fetch', 'install', 'restart']);
  });

  it('does nothing while the setting is off, and checks as soon as it is turned on', async () => {
    const { w, tick } = setup();
    w.on = false; w.idle = HOUR; w.staged = '9.0.0';
    await tick(HOUR);
    expect(w.calls).toEqual([]);
    w.on = true; w.idle = 0;
    await tick(HOUR + MIN);
    expect(w.calls).toEqual(['fetch']);
  });

  it('tries again an hour after a failed check, and a day after a good one', async () => {
    const { w, tick } = setup();
    w.fetchFails = true;
    await tick(HOUR); await tick(HOUR + 59 * MIN);
    expect(w.calls).toHaveLength(1);
    w.fetchFails = false;
    await tick(2 * HOUR); await tick(25 * HOUR);
    expect(w.calls).toHaveLength(2);
    await tick(26 * HOUR);
    expect(w.calls).toHaveLength(3);
  });

  it('a version that cannot be installed restarts nothing and is not fetched again before a day', async () => {
    const { w, tick } = setup();
    w.idle = HOUR; w.installFails = true;
    await tick(HOUR); await tick(3 * HOUR);
    expect(w.calls).toEqual(['fetch', 'install']);
  });

  it('waits with the restart when someone came back during the installation', async () => {
    const w = { idle: IDLE_BEFORE_UPDATE, calls: [] as string[] };
    const tick = autoUpdater({
      on: () => true, idleMs: () => w.idle, staged: () => '9.0.0', log: () => undefined, fetch: async () => undefined,
      install: async () => { w.calls.push('install'); w.idle = 0; }, restart: async () => { w.calls.push('restart'); },
    });
    await tick(HOUR); await tick(HOUR + MIN);
    expect(w.calls).toEqual(['install']);
    w.idle = IDLE_BEFORE_UPDATE;
    await tick(2 * HOUR);
    expect(w.calls).toEqual(['install', 'restart']);
  });

  it('finds the application above the program an earlier update left in between', () => {
    const app = '/Applications/ABAP ADT MCP.app/Contents/MacOS/ABAP ADT MCP';
    const table: Record<number, string> = { 30: '  20 /Applications/ABAP ADT MCP.app/Contents/Resources/abap-adt-mcp ui --native --app ' + app, 20: `    1 ${app} --background`, 1: '    0 /sbin/launchd' };
    const ps = (pid: number) => table[pid] ?? (() => { throw new Error('no such process'); })();
    expect(appPid(app, 20, ps)).toBe(20);
    expect(appPid(app, 30, ps)).toBe(20);
    expect(appPid('/other/app', 30, ps)).toBeUndefined();
  });
});
