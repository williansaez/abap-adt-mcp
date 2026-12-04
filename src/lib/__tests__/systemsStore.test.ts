import fs from 'fs';
import os from 'os';
import path from 'path';
import { readStore, writeStore, StoreConflictError } from '../systemsStore';
import { validateSystemsObject, systemsFilePath, configSource, toSystemConfig } from '../systems';

const unix = process.platform !== 'win32';

function tmpFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adtstore-'));
  return path.join(dir, 'nested', 'systems.json');
}

describe('systems store', () => {
  it('reads a missing file as empty', () => {
    expect(readStore(tmpFile())).toEqual({ exists: false, raw: {}, version: 'none' });
  });

  it('creates folder 0700 and file 0600 on first write', () => {
    const file = tmpFile();
    const raw = { DEV: { url: 'https://dev.example:44300', client: '100' } };
    writeStore(file, raw, 'none');
    if (unix) {
      expect(fs.statSync(path.dirname(file)).mode & 0o777).toBe(0o700);
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    }
    expect(readStore(file)).toMatchObject({ exists: true, raw });
  });

  it('keeps the previous content in .bak', () => {
    const file = tmpFile();
    const first = { DEV: { url: 'https://dev.example:44300' } };
    const s1 = writeStore(file, first, 'none');
    writeStore(file, { QAS: { url: 'https://qas.example:44300' } }, s1.version);
    expect(JSON.parse(fs.readFileSync(file + '.bak', 'utf8'))).toEqual(first);
  });

  it('refuses a stale version and keeps the hand edit', () => {
    const file = tmpFile();
    const s1 = writeStore(file, { DEV: { url: 'https://dev.example:44300' } }, 'none');
    const manual = JSON.stringify({ HAND: { url: 'https://hand.example' } });
    fs.writeFileSync(file, manual);
    const later = new Date(Date.now() + 2000);
    fs.utimesSync(file, later, later);
    expect(() => writeStore(file, { X: { url: 'https://x.example' } }, s1.version)).toThrow(StoreConflictError);
    expect(fs.readFileSync(file, 'utf8')).toBe(manual);
  });

  it('refuses an invalid configuration and leaves the file alone', () => {
    const file = tmpFile();
    const s1 = writeStore(file, { DEV: { url: 'https://dev.example:44300' } }, 'none');
    const before = fs.readFileSync(file, 'utf8');
    expect(() => writeStore(file, { DEV: { url: 'not a url' } }, s1.version)).toThrow(/not a valid http/);
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
  });

  it('a leftover temp file does not keep its loose mode', () => {
    if (!unix) return;
    const file = tmpFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp-${process.pid}`, 'old', { mode: 0o644 });
    writeStore(file, { DEV: { url: 'https://dev.example:44300' } }, 'none');
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });

  it('allows writing an empty map (last entry deleted)', () => {
    const file = tmpFile();
    const s1 = writeStore(file, { DEV: { url: 'https://dev.example:44300' } }, 'none');
    expect(writeStore(file, {}, s1.version).raw).toEqual({});
  });

  it('reports invalid JSON on disk', () => {
    const file = tmpFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{ nope');
    const snap = readStore(file);
    expect(snap.exists).toBe(true);
    expect(snap.raw).toEqual({});
    expect(snap.parseError).toMatch(/JSON/);
  });
});

describe('systems helpers', () => {
  it('validateSystemsObject accepts ${env:X} without the variable', () => {
    expect(() => validateSystemsObject({ DEV: { url: 'https://h:44300', authType: 'basic', user: 'U', password: '${env:NOPE_X_UNSET}' } })).not.toThrow();
  });

  it('toSystemConfig builds a config for one entry', () => {
    expect(toSystemConfig('DEV', { url: 'https://h:44300', client: '100' })).toMatchObject({ name: 'DEV', authType: 'sso', client: '100' });
  });

  it('systemsFilePath falls back to ~/.abap-adt-mcp when nothing sits next to the build', () => {
    expect(systemsFilePath({}, () => false)).toBe(path.join(os.homedir(), '.abap-adt-mcp', 'systems.json'));
    expect(systemsFilePath({}, () => true)).not.toBe(path.join(os.homedir(), '.abap-adt-mcp', 'systems.json'));
  });

  it('systemsFilePath honours SAP_SYSTEMS_FILE', () => {
    expect(systemsFilePath({ SAP_SYSTEMS_FILE: '/x/s.json' })).toBe('/x/s.json');
    expect(systemsFilePath({})).toMatch(/systems\.json$/);
  });

  it('configSource is env for SAP_SYSTEMS, file otherwise', () => {
    expect(configSource({ SAP_SYSTEMS: '{}' })).toBe('env');
    expect(configSource({ SAP_SYSTEMS_FILE: '/nonexistent/s.json' })).toBe('file');
    expect(configSource({ SAP_SYSTEMS_FILE: '/nonexistent/s.json', SAP_URL: 'https://h' })).toBe('env');
  });
});
