import fs from 'fs';
import os from 'os';
import path from 'path';
import { cleanLoginProfiles } from '../profileCleanup';

jest.spyOn(console, 'error').mockImplementation(() => undefined);

describe('cleanLoginProfiles', () => {
  let home: string;
  const at = (...p: string[]) => path.join(home, '.abap-adt-mcp', 'sso', ...p);
  const put = (...p: string[]) => { fs.mkdirSync(path.dirname(at(...p)), { recursive: true }); fs.writeFileSync(at(...p), 'x'); };
  const profile = (name: string) => {
    put(name, 'Default', 'Cookies'); put(name, 'Local State');
    put(name, 'WidevineCdm', '4.10.3112.0', 'cdm'); put(name, 'component_crx_cache', 'a'.repeat(64)); put(name, 'Subresource Filter', 'Indexed Rules', 'r');
  };
  beforeEach(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'sso-clean-')); });
  afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

  it('removes the components, keeps the session, and finds nothing the second time', async () => {
    profile('a.example'); profile('b.example');
    expect(await cleanLoginProfiles(home, {})).toBe(2);
    expect(fs.readdirSync(at('a.example')).sort()).toEqual(['Default', 'Local State']);
    expect(fs.existsSync(at('a.example', 'Default', 'Cookies'))).toBe(true);
    expect(await cleanLoginProfiles(home, {})).toBe(0);
  });

  it('leaves unknown folders, and a known one with unexpected content', async () => {
    profile('a.example'); put('a.example', 'Something Else', '1.0', 'x'); put('a.example', 'WidevineCdm', 'notes.txt');
    await cleanLoginProfiles(home, {});
    expect(fs.readdirSync(at('a.example')).sort()).toEqual(['Default', 'Local State', 'Something Else', 'WidevineCdm']);
  });

  it('leaves a profile a browser has open, and the folder the user chose', async () => {
    profile('open.example'); profile('win.example'); profile('mine'); profile('stale.example');
    fs.symlinkSync(`host-${process.pid}`, at('open.example', 'SingletonLock'));
    fs.symlinkSync('host-2147483646', at('stale.example', 'SingletonLock')); // left by a browser that crashed
    put('win.example', 'lockfile');
    expect(await cleanLoginProfiles(home, { SAP_BROWSER_PROFILE_DIR: at('mine') })).toBe(1);
    for (const p of ['open.example', 'win.example', 'mine']) expect(fs.existsSync(at(p, 'WidevineCdm'))).toBe(true);
    expect(fs.existsSync(at('stale.example', 'WidevineCdm'))).toBe(false);
  });

  it('does nothing without a profile folder', async () => { expect(await cleanLoginProfiles(home, {})).toBe(0); });
});
