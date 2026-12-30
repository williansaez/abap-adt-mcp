import fs from 'fs';
import os from 'os';
import path from 'path';
import { applySettings, outsideEnv, readSettings, settableToolsets, settingsFile, settingsState, SettingsValidationError, writeSettings } from '../settings';
import { TOOLSETS } from '../../toolManifest';

const home = () => fs.mkdtempSync(path.join(os.tmpdir(), 'adt-settings-'));
const put = (h: string, content: string) => {
  fs.mkdirSync(path.dirname(settingsFile(h)), { recursive: true });
  fs.writeFileSync(settingsFile(h), content);
};
const ABS = path.resolve(os.tmpdir(), 'sap-exports');

describe('settings file', () => {
  it('reads nothing from a missing file, without a warning', () => {
    expect(readSettings(home())).toMatchObject({ values: {} });
    expect(readSettings(home()).warning).toBeUndefined();
  });

  it('writes the values it validated, private, and reads them back', () => {
    const h = home();
    const out = writeSettings(h, { readOnly: true, audit: false, disabledToolsets: ['git', 'debugger'], requestTimeoutSeconds: 900, exportRoot: ABS });
    expect(out).toEqual({ readOnly: true, audit: false, disabledToolsets: ['git', 'debugger'], requestTimeoutSeconds: 900, exportRoot: ABS });
    expect(readSettings(h).values).toEqual(out);
    if (process.platform !== 'win32') {
      expect(fs.statSync(settingsFile(h)).mode & 0o777).toBe(0o600);
      expect(fs.statSync(path.dirname(settingsFile(h))).mode & 0o777).toBe(0o700);
    }
    expect(fs.readdirSync(path.dirname(settingsFile(h)))).toEqual(['settings.json']); // no temp file left behind
  });

  it('takes the toolset names from the manifest, never core', () => {
    expect(settableToolsets()).toEqual(Object.keys(TOOLSETS).filter((n) => n !== 'core'));
    expect(() => writeSettings(home(), { disabledToolsets: ['core'] })).toThrow(/unknown toolset "core"/);
  });

  it('says what is wrong with each invalid field', () => {
    let err: any;
    try { writeSettings(home(), { readOnly: 'yes', disabledToolsets: ['nope'], requestTimeoutSeconds: 5, exportRoot: 'relative/dir', browserPath: 42 }); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(SettingsValidationError);
    expect(Object.keys(err.problems).sort()).toEqual(['browserPath', 'disabledToolsets', 'exportRoot', 'readOnly', 'requestTimeoutSeconds']);
    expect(err.problems.readOnly).toMatch(/true or false/);
    expect(err.problems.disabledToolsets).toMatch(/unknown toolset "nope"/);
    expect(err.problems.requestTimeoutSeconds).toMatch(/10 to 3600/);
    expect(err.problems.exportRoot).toMatch(/full path/);
    expect(() => writeSettings(home(), { requestTimeoutSeconds: 3601 })).toThrow(/10 to 3600/);
    expect(() => writeSettings(home(), { requestTimeoutSeconds: 10.5 })).toThrow(/whole number/);
  });

  it('validates before it writes: a refused save leaves the file as it was', () => {
    const h = home();
    writeSettings(h, { readOnly: true });
    expect(() => writeSettings(h, { readOnly: false, requestTimeoutSeconds: 1 })).toThrow();
    expect(readSettings(h).values).toEqual({ readOnly: true });
  });

  it('accepts a whole number written as text, and clears a setting with an empty value', () => {
    const h = home();
    expect(writeSettings(h, { requestTimeoutSeconds: '120', exportRoot: '  ', browserPath: null, disabledToolsets: [] })).toEqual({ requestTimeoutSeconds: 120 });
  });

  it('ignores unknown keys on read and drops them on write', () => {
    const h = home();
    put(h, JSON.stringify({ readOnly: true, somethingNew: 1 }));
    expect(readSettings(h)).toMatchObject({ values: { readOnly: true } });
    writeSettings(h, { ...readSettings(h).values, somethingNew: 1 });
    expect(JSON.parse(fs.readFileSync(settingsFile(h), 'utf8'))).toEqual({ readOnly: true });
  });

  it('treats a file that is not JSON as empty and warns, without throwing', () => {
    const h = home();
    put(h, '{ not json');
    const r = readSettings(h);
    expect(r.values).toEqual({});
    expect(r.warning).toMatch(/not valid JSON/);
    const env: NodeJS.ProcessEnv = {};
    const warnings: string[] = [];
    expect(applySettings(env, h, (m) => warnings.push(m))).toEqual([]);
    expect(warnings).toHaveLength(1);
    put(h, '[1]');
    expect(readSettings(h).warning).toMatch(/does not hold a JSON object/);
  });

  it('skips a value that is not allowed and keeps the others', () => {
    const h = home();
    put(h, JSON.stringify({ readOnly: true, requestTimeoutSeconds: 1 }));
    const r = readSettings(h);
    expect(r.values).toEqual({ readOnly: true });
    expect(r.warning).toMatch(/requestTimeoutSeconds/);
  });
});

describe('applySettings', () => {
  it('fills the variables the server reads, in the form it reads them', () => {
    const h = home();
    writeSettings(h, { readOnly: true, audit: false, disabledToolsets: ['git', 'debugger'], requestTimeoutSeconds: 900, exportRoot: ABS, browserPath: ABS });
    const env: NodeJS.ProcessEnv = {};
    expect(applySettings(env, h).sort()).toEqual(['audit', 'browserPath', 'disabledToolsets', 'exportRoot', 'readOnly', 'requestTimeoutSeconds']);
    expect(env).toEqual({ MCP_READ_ONLY: 'true', MCP_AUDIT_FILE: 'off', MCP_DISABLED_TOOLSETS: 'git,debugger', SAP_REQUEST_TIMEOUT_SECONDS: '900', MCP_EXPORT_ROOT: ABS, SAP_BROWSER_PATH: ABS });
  });

  it('sets nothing for a switch left at its usual value', () => {
    const h = home();
    writeSettings(h, { readOnly: false, audit: true });
    const env: NodeJS.ProcessEnv = {};
    expect(applySettings(env, h)).toEqual([]);
    expect(env).toEqual({});
  });

  it('never overrides a variable set from outside', () => {
    const h = home();
    writeSettings(h, { readOnly: true, requestTimeoutSeconds: 900 });
    const env: NodeJS.ProcessEnv = { MCP_READ_ONLY: '0' };
    expect(applySettings(env, h)).toEqual(['requestTimeoutSeconds']);
    expect(env.MCP_READ_ONLY).toBe('0');
    expect(applySettings(env, h)).toEqual(['requestTimeoutSeconds']); // again: still not touched
    expect(env.MCP_READ_ONLY).toBe('0');
  });

  it('can run again and follows the file, removing what it set once the file no longer asks for it', () => {
    const h = home();
    const env: NodeJS.ProcessEnv = {};
    writeSettings(h, { readOnly: true, requestTimeoutSeconds: 900 });
    applySettings(env, h);
    writeSettings(h, { requestTimeoutSeconds: 120 });
    applySettings(env, h);
    expect(env).toEqual({ SAP_REQUEST_TIMEOUT_SECONDS: '120' });
  });
});

describe('settingsState', () => {
  it('tells default, file and env apart, and tells a variable it applied itself from one set outside', () => {
    const h = home();
    writeSettings(h, { audit: false, requestTimeoutSeconds: 900, exportRoot: ABS });
    const env: NodeJS.ProcessEnv = { MCP_EXPORT_ROOT: '/srv/exports', SAP_BROWSER_PATH: '/opt/chrome' };
    // Before applySettings every variable counts as set from outside; after it, the ones it set count as the file's.
    applySettings(env, h);
    const by = Object.fromEntries(settingsState(env, h).map((s) => [s.key, s]));
    expect(by.readOnly).toEqual({ key: 'readOnly', value: false, source: 'default' });
    expect(by.audit).toEqual({ key: 'audit', value: false, source: 'file' });
    expect(by.requestTimeoutSeconds).toEqual({ key: 'requestTimeoutSeconds', value: 900, source: 'file' });
    expect(by.disabledToolsets).toEqual({ key: 'disabledToolsets', value: [], source: 'default' });
    expect(by.exportRoot).toEqual({ key: 'exportRoot', value: '/srv/exports', source: 'env' }); // the file asked for ABS, the outside won
    expect(by.browserPath).toEqual({ key: 'browserPath', value: '/opt/chrome', source: 'env' });
  });

  it('shows the value an outside variable stands for', () => {
    const env: NodeJS.ProcessEnv = { MCP_READ_ONLY: 'yes', MCP_AUDIT_FILE: 'off', MCP_DISABLED_TOOLSETS: 'git, core, debugger', SAP_REQUEST_TIMEOUT_SECONDS: '30' };
    const by = Object.fromEntries(settingsState(env, home()).map((s) => [s.key, s]));
    expect(by.readOnly).toMatchObject({ value: true, source: 'env' });
    expect(by.audit).toMatchObject({ value: false, source: 'env' });
    expect(by.disabledToolsets).toMatchObject({ value: ['git', 'debugger'], source: 'env' });
    expect(by.requestTimeoutSeconds).toMatchObject({ value: 30, source: 'env' });
    expect(settingsState({ MCP_AUDIT_FILE: '/var/log/a.jsonl' }, home()).find((s) => s.key === 'audit')).toMatchObject({ value: true, source: 'env' });
  });

  it('reports what was saved after the server started as the file, not as fixed', () => {
    const h = home();
    const env: NodeJS.ProcessEnv = {};
    writeSettings(h, { readOnly: true });
    applySettings(env, h);
    writeSettings(h, { readOnly: false });
    expect(settingsState(env, h).find((s) => s.key === 'readOnly')).toEqual({ key: 'readOnly', value: false, source: 'file' });
  });
});

describe('update by itself', () => {
  const value = (h: string, env: NodeJS.ProcessEnv = {}) => { applySettings(env, h); return settingsState(env, h).find((s) => s.key === 'autoUpdate'); };

  it('is on until the person turns it off, and stays off then', () => {
    const h = home();
    expect(value(h)).toEqual({ key: 'autoUpdate', value: true, source: 'default' });
    writeSettings(h, { autoUpdate: false });
    expect(value(h)).toEqual({ key: 'autoUpdate', value: false, source: 'file' });
    expect(value(home(), { MCP_AUTO_UPDATE: 'false' })).toEqual({ key: 'autoUpdate', value: false, source: 'env' });
  });

  it('the program that takes over after an update can still change the saved settings', () => {
    const h = home();
    writeSettings(h, { autoUpdate: false, readOnly: true });
    const env: NodeJS.ProcessEnv = { MCP_MAX_ROWS: '5' };
    applySettings(env, h);
    const next = outsideEnv(env);
    expect(next).toEqual({ MCP_MAX_ROWS: '5' });
    applySettings(next, h);
    expect(settingsState(next, h).filter((s) => s.source === 'env').map((s) => s.key)).toEqual(['maxRows']);
  });
});
