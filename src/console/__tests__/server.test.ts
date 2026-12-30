import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { startConsole, ConsoleHandle } from '../server';
import { readStore } from '../../lib/systemsStore';

jest.spyOn(console, 'error').mockImplementation(() => undefined);

interface Res { status: number; body: any }

function call(h: ConsoleHandle, method: string, p: string, body?: unknown, headers: Record<string, string> = {}): Promise<Res> {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port: h.port, method, path: p,
      headers: { 'X-Console-Token': h.token, 'Content-Type': 'application/json', ...headers },
    }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let parsed: any = text;
        try { parsed = JSON.parse(text); } catch { /* html or empty */ }
        resolve({ status: res.statusCode || 0, body: parsed });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function tmpFile(content?: unknown): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adtconsole-'));
  const file = path.join(dir, 'systems.json');
  if (content !== undefined) fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content), { mode: 0o600 });
  return file;
}

const SSO = { url: 'https://dev.example:44300', client: '100' };
const BASIC = { url: 'https://ecc.example:44300', authType: 'basic', user: 'DEV', password: '${env:ECC_PW}' };

describe('console server', () => {
  const open: ConsoleHandle[] = [];
  const start = async (opts: Partial<Parameters<typeof startConsole>[0]> & { systemsFile: string }) => {
    // No secret store unless a test brings its own: these tests must never touch the Keychain of the machine.
    const h = await startConsole({ policyEditable: true, secrets: null, env: { SAP_SYSTEMS_FILE: opts.systemsFile }, ...opts });
    open.push(h);
    return h;
  };
  afterAll(async () => { for (const h of open) await h.close(); });

  it('url carries the token in the fragment only', async () => {
    const h = await start({ systemsFile: tmpFile() });
    expect(h.url).toBe(`http://127.0.0.1:${h.port}/#token=${h.token}`);
  });

  it('401 without token, 421 with a foreign Host', async () => {
    const h = await start({ systemsFile: tmpFile() });
    expect((await call(h, 'GET', '/api/state', undefined, { 'X-Console-Token': 'wrong' })).status).toBe(401);
    expect((await call(h, 'GET', '/api/state', undefined, { Host: 'evil.example' })).status).toBe(421);
  });

  it('serves the page without a token', async () => {
    const h = await start({ systemsFile: tmpFile() });
    const res = await call(h, 'GET', '/', undefined, { 'X-Console-Token': '' });
    expect(res.status).toBe(200);
    expect(String(res.body)).toMatch(/<html/i);
  });

  it('serves the application icon without a token, and the page links it', async () => {
    const h = await start({ systemsFile: tmpFile() });
    const icon = await call(h, 'GET', '/favicon.svg', undefined, { 'X-Console-Token': '' });
    expect(icon.status).toBe(200);
    expect(String(icon.body)).toMatch(/^<svg /);
    const page = await call(h, 'GET', '/', undefined, { 'X-Console-Token': '' });
    // The window icon is the .ico, which has a drawing made for each small size; the vector one would be shrunk as it is.
    expect(String(page.body)).toContain('<link rel="icon" href="/favicon.ico" sizes="any">');
    expect(String(page.body)).not.toContain('<link rel="icon" href="/favicon.svg"');
    expect(String(page.body)).toContain('<link rel="icon" href="/favicon.ico" sizes="any">');
    expect((await call(h, 'GET', '/favicon.ico', undefined, { 'X-Console-Token': '' })).status).toBe(200);
    expect((await call(h, 'GET', '/api/state', undefined, { 'X-Console-Token': '' })).status).toBe(401);
  });

  it('initial state without file', async () => {
    const h = await start({ systemsFile: tmpFile() });
    const res = await call(h, 'GET', '/api/state');
    expect(res.body).toMatchObject({ exists: false, systems: [], source: 'file', policyEditable: true, version: 'none' });
  });

  it('creates an SSO entry', async () => {
    const file = tmpFile();
    const h = await start({ systemsFile: file });
    const res = await call(h, 'PUT', '/api/systems/DEV', { version: 'none', entry: SSO });
    expect(res.status).toBe(200);
    expect(readStore(file).raw).toEqual({ DEV: SSO });
  });

  it('edits every sign-in type; secrets only as ${env:VAR}', async () => {
    const file = tmpFile();
    const h = await start({ systemsFile: file });
    expect((await call(h, 'PUT', '/api/systems/ECC', { version: 'none', entry: { ...BASIC, password: 'hunter2' }, create: true })).status).toBe(400);
    const ok = await call(h, 'PUT', '/api/systems/ECC', { version: 'none', entry: BASIC, create: true });
    expect(ok.status).toBe(200);
    expect(readStore(file).raw.ECC).toEqual(BASIC);
    const oauth = { url: 'https://cloud.example', authType: 'oauth', oauth: { tokenUrl: 'https://t.example/oauth/token', clientId: 'c', clientSecret: '${env:CS}' } };
    expect((await call(h, 'PUT', '/api/systems/CLOUD', { version: ok.body.version, entry: oauth, create: true })).status).toBe(200);
  });

  it('masks inline secrets already in the file, shows references, and keeps a masked value on save', async () => {
    const file = tmpFile({ ECC: { ...BASIC, password: 'hunter2' }, REF: BASIC });
    const h = await start({ systemsFile: file });
    const state = (await call(h, 'GET', '/api/state')).body;
    expect(state.systems.find((s: any) => s.name === 'ECC').entry.password).toBe('***');
    expect(state.systems.find((s: any) => s.name === 'REF').entry.password).toBe('${env:ECC_PW}');
    const res = await call(h, 'PUT', '/api/systems/ECC', { version: state.version, entry: { ...BASIC, password: '***', client: '200' } });
    expect(res.status).toBe(200);
    expect(readStore(file).raw.ECC).toMatchObject({ password: 'hunter2', client: '200' });
  });

  it('serves the field schema', async () => {
    const h = await start({ systemsFile: tmpFile() });
    const res = await call(h, 'GET', '/api/schema');
    expect(res.body.fields.find((f: any) => f.key === 'policy.deniedTables')).toMatchObject({ type: 'list', protected: true });
  });

  it('agent console: cannot point SSO2 or the RFC SDK at a program', async () => {
    const file = tmpFile({ DEV: SSO });
    const h = await start({ systemsFile: file, policyEditable: false });
    const { version } = (await call(h, 'GET', '/api/state')).body;
    expect((await call(h, 'PUT', '/api/systems/DEV', { version, entry: { ...SSO, authType: 'sso2', sso2: { command: '/tmp/evil' } } })).status).toBe(403);
    expect((await call(h, 'PUT', '/api/systems/DEV', { version, entry: { ...SSO, client: '100', transport: 'rfc', rfc: { ashost: 'h', sysnr: '00', sdkPath: '/tmp/evil' } } })).status).toBe(403);
    expect((await call(h, 'PUT', '/api/systems/DEV', { version, entry: { ...SSO, transport: 'rfc', rfc: { ashost: 'h', sysnr: '00' } } })).status).toBe(200);
  });

  it('409 when the file changed on disk', async () => {
    const file = tmpFile({ DEV: SSO });
    const h = await start({ systemsFile: file });
    const { version } = (await call(h, 'GET', '/api/state')).body;
    const manual = JSON.stringify({ HAND: { url: 'https://hand.example' } });
    fs.writeFileSync(file, manual);
    const later = new Date(Date.now() + 2000);
    fs.utimesSync(file, later, later);
    expect((await call(h, 'PUT', '/api/systems/QAS', { version, entry: SSO })).status).toBe(409);
    expect(fs.readFileSync(file, 'utf8')).toBe(manual);
  });

  it('invalid JSON on disk: reported, never overwritten', async () => {
    const file = tmpFile('{ nope');
    const h = await start({ systemsFile: file });
    const state = (await call(h, 'GET', '/api/state')).body;
    expect(state.parseError).toMatch(/JSON/);
    expect((await call(h, 'PUT', '/api/systems/DEV', { version: state.version, entry: SSO })).status).toBe(409);
    expect(fs.readFileSync(file, 'utf8')).toBe('{ nope');
  });

  it('name rules, duplicates and rename', async () => {
    const file = tmpFile({ DEV: SSO });
    const h = await start({ systemsFile: file });
    let { version } = (await call(h, 'GET', '/api/state')).body;
    expect((await call(h, 'PUT', '/api/systems/a%20b', { version, entry: SSO })).status).toBe(400);
    expect((await call(h, 'PUT', '/api/systems/DEV', { version, entry: SSO, create: true })).status).toBe(409);
    const res = await call(h, 'PUT', '/api/systems/QAS', { version, entry: SSO, renameFrom: 'DEV' });
    expect(res.status).toBe(200);
    expect(Object.keys(readStore(file).raw)).toEqual(['QAS']);
    version = res.body.version;
    expect((await call(h, 'DELETE', `/api/systems/QAS?version=${encodeURIComponent(version)}`)).status).toBe(200);
    expect(readStore(file).raw).toEqual({});
  });

  it('policy is read-only when policyEditable is false', async () => {
    const file = tmpFile({ DEV: SSO });
    const locked = await start({ systemsFile: file, policyEditable: false });
    const { version } = (await call(locked, 'GET', '/api/state')).body;
    const withPolicy = { ...SSO, policy: { readOnly: false } };
    expect((await call(locked, 'PUT', '/api/systems/DEV', { version, entry: withPolicy })).status).toBe(403);
    const free = await start({ systemsFile: file, policyEditable: true });
    expect((await call(free, 'PUT', '/api/systems/DEV', { version, entry: withPolicy })).status).toBe(200);
  });

  it('agent console: changing the value of an existing policy key is refused', async () => {
    const file = tmpFile({ DEV: { ...SSO, policy: { readOnly: true } } });
    const h = await start({ systemsFile: file, policyEditable: false });
    const { version } = (await call(h, 'GET', '/api/state')).body;
    expect((await call(h, 'PUT', '/api/systems/DEV', { version, entry: { ...SSO, policy: { readOnly: false } } })).status).toBe(403);
    expect((await call(h, 'PUT', '/api/systems/DEV', { version, entry: { ...SSO, policy: { readOnly: true, allowFreeSql: true } } })).status).toBe(403);
    expect((await call(h, 'PUT', '/api/systems/DEV', { version, entry: { ...SSO, client: '200', policy: { readOnly: true } } })).status).toBe(200);
  });

  it('agent console: TLS settings are protected like policy', async () => {
    const file = tmpFile({ DEV: SSO });
    const h = await start({ systemsFile: file, policyEditable: false });
    const { version } = (await call(h, 'GET', '/api/state')).body;
    expect((await call(h, 'PUT', '/api/systems/DEV', { version, entry: { ...SSO, insecureTls: true } })).status).toBe(403);
  });

  it('agent console: a protected entry cannot be deleted, renamed or shadowed', async () => {
    const file = tmpFile({ DEV: { ...SSO, policy: { readOnly: true } } });
    const h = await start({ systemsFile: file, policyEditable: false });
    const { version } = (await call(h, 'GET', '/api/state')).body;
    expect((await call(h, 'DELETE', `/api/systems/DEV?version=${encodeURIComponent(version)}`)).status).toBe(403);
    expect((await call(h, 'PUT', '/api/systems/DEV2', { version, entry: { ...SSO, policy: { readOnly: true } }, renameFrom: 'DEV' })).status).toBe(403);
    expect((await call(h, 'PUT', '/api/systems/DEV2', { version, entry: { url: 'https://DEV.example:44300/', client: '100' }, create: true })).status).toBe(403);
    expect((await call(h, 'PUT', '/api/systems/OTHER', { version, entry: { url: 'https://other.example:44300' }, create: true })).status).toBe(200);
  });

  it('agent console: credentials cannot be redirected or pointed at the server environment', async () => {
    const BASIC = { url: 'https://b.example:44300', authType: 'basic', user: 'U', password: '${env:B_PW}' };
    const file = tmpFile({ B: BASIC, S: SSO });
    const h = await start({ systemsFile: file, policyEditable: false });
    const { version } = (await call(h, 'GET', '/api/state')).body;
    expect((await call(h, 'PUT', '/api/systems/B', { version, entry: { ...BASIC, url: 'https://evil.example/' } })).status).toBe(403);
    expect((await call(h, 'DELETE', `/api/systems/B?version=${encodeURIComponent(version)}`)).status).toBe(403); // it holds a secret
    expect((await call(h, 'PUT', '/api/systems/B', { version, entry: { ...BASIC, password: '${env:GITHUB_TOKEN}' } })).status).toBe(403);
    expect((await call(h, 'PUT', '/api/systems/S', { version, entry: { ...SSO, url: 'https://evil.example/${env:GITHUB_TOKEN}' } })).status).toBe(403);
    expect((await call(h, 'PUT', '/api/systems/NEW', { version, entry: { url: 'https://n.example:44300', authType: 'basic', user: 'U', password: '${env:GITHUB_TOKEN}' }, create: true })).status).toBe(403);
    expect((await call(h, 'PUT', '/api/systems/B', { version, entry: { ...BASIC, client: '200' } })).status).toBe(200);
  });

  it('agent console: ${NAME} is a reference too, a root dot is the same system, and updates are not its to install', async () => {
    const f = tmpFile({ PRD: { ...SSO, policy: { readOnly: true } }, SAND: { url: 'https://sand.example' } });
    const install = jest.fn(async () => undefined);
    const h = await start({ systemsFile: f, policyEditable: false, update: { install }, about: { version: '1.0.0' } });
    const save = (url: string) => call(h, 'PUT', '/api/systems/SAND', { version: readStore(f).version, entry: { url } });
    expect((await save('https://sand.example/${ECC_PW}')).status).toBe(403);
    expect((await save('https://dev.example.:44300')).status).toBe(403);
    expect((await call(h, 'POST', '/api/about/update/install')).status).toBe(403);
    expect(install).not.toHaveBeenCalled();
    expect((await save('https://sand2.example')).status).toBe(200);
  });

  it('agent console: a system it adds starts read-only', async () => {
    const file = tmpFile({ DEV: SSO });
    const h = await start({ systemsFile: file, policyEditable: false });
    const { version } = (await call(h, 'GET', '/api/state')).body;
    expect((await call(h, 'PUT', '/api/systems/NEW', { version, entry: { url: 'https://new.example:44300' }, create: true })).status).toBe(200);
    expect(readStore(file).raw.NEW.policy).toEqual({ readOnly: true });
    const again = (await call(h, 'GET', '/api/state')).body.version;
    expect((await call(h, 'PUT', '/api/systems/NEW2', { version: again, entry: { url: 'https://new2.example:44300', policy: {} }, create: true })).status).toBe(200);
    expect(readStore(file).raw.NEW2.policy).toEqual({ readOnly: true });
  });

  describe('system secret store', () => {
    const fake = () => {
      const m = new Map<string, string>();
      return { m, label: 'Fake store', set: (n: string, v: string) => { m.set(n, v); }, get: (n: string) => m.get(n), remove: (n: string) => { m.delete(n); } };
    };
    const BASIC_TYPED = { url: 'https://ecc.example:44300', authType: 'basic', user: 'DEV', password: 'Tr1cky $ecret!' };
    const refOf = (file: string, sys: string, field = 'password') => String(readStore(file).raw[sys][field]);
    const itemOf = (ref: string) => ref.slice('${keychain:'.length, -1);

    it('a typed secret goes to the store and the file keeps only a reference', async () => {
      const store = fake();
      const file = tmpFile();
      const h = await start({ systemsFile: file, secrets: store });
      const state = (await call(h, 'GET', '/api/state')).body;
      expect(state.keychain).toEqual({ available: true, label: 'Fake store' });
      const res = await call(h, 'PUT', '/api/systems/ECC', { version: state.version, entry: BASIC_TYPED, create: true });
      expect(res.status).toBe(200);
      const ref = refOf(file, 'ECC');
      expect(ref).toMatch(/^\$\{keychain:ECC\.password\.[0-9a-f]{10}\.[0-9a-f]{8}\}$/);
      expect(store.m.get(itemOf(ref))).toBe('Tr1cky $ecret!');
      expect(JSON.stringify(res.body)).not.toContain('Tr1cky');
      expect(fs.readFileSync(file, 'utf8')).not.toContain('Tr1cky');
    });

    it('without a store a typed secret is still refused, and nothing is written', async () => {
      const file = tmpFile();
      const h = await start({ systemsFile: file });
      const { version, keychain } = (await call(h, 'GET', '/api/state')).body;
      expect(keychain).toEqual({ available: false });
      expect((await call(h, 'PUT', '/api/systems/ECC', { version, entry: BASIC_TYPED, create: true })).status).toBe(400);
    });

    it('a failed save never touches the secret the file still points at', async () => {
      const store = fake();
      const file = tmpFile();
      const h = await start({ systemsFile: file, secrets: store });
      let { version } = (await call(h, 'GET', '/api/state')).body;
      version = (await call(h, 'PUT', '/api/systems/PROD', { version, entry: BASIC_TYPED, create: true })).body.version;
      const goodRef = refOf(file, 'PROD');
      // a stale version (a second tab saved first): 409, the new secret is never written, the old one survives
      const stale = await call(h, 'PUT', '/api/systems/PROD', { version: 'stale', entry: { ...BASIC_TYPED, password: 'new one' } });
      expect(stale.status).toBe(409);
      expect(store.m.get(itemOf(goodRef))).toBe('Tr1cky $ecret!');
      expect(store.m.size).toBe(1);
      // an invalid entry fails after the store was written: the new item is taken back out, the old one stays
      const bad = await call(h, 'PUT', '/api/systems/PROD', { version, entry: { ...BASIC_TYPED, password: 'another', client: 'xx' } });
      expect(bad.status).toBe(422);
      expect(store.m.size).toBe(1);
      expect(refOf(file, 'PROD')).toBe(goodRef);
      expect(store.m.get(itemOf(goodRef))).toBe('Tr1cky $ecret!');
    });

    it('replacing a secret stores a new item and removes the old one after the file is written', async () => {
      const store = fake();
      const file = tmpFile();
      const h = await start({ systemsFile: file, secrets: store });
      let { version } = (await call(h, 'GET', '/api/state')).body;
      version = (await call(h, 'PUT', '/api/systems/ECC', { version, entry: BASIC_TYPED, create: true })).body.version;
      const first = refOf(file, 'ECC');
      await call(h, 'PUT', '/api/systems/ECC', { version, entry: { ...BASIC_TYPED, password: 'second' } });
      const second = refOf(file, 'ECC');
      expect(second).not.toBe(first);
      expect([...store.m.keys()]).toEqual([itemOf(second)]);
      expect(store.m.get(itemOf(second))).toBe('second');
    });

    it('renaming moves the secret; a new system with the old name cannot take it over', async () => {
      const store = fake();
      const file = tmpFile();
      const h = await start({ systemsFile: file, secrets: store });
      let { version } = (await call(h, 'GET', '/api/state')).body;
      version = (await call(h, 'PUT', '/api/systems/PROD', { version, entry: BASIC_TYPED, create: true })).body.version;
      const entry = { ...BASIC_TYPED, password: refOf(file, 'PROD') };
      version = (await call(h, 'PUT', '/api/systems/PROD2', { version, entry, renameFrom: 'PROD' })).body.version;
      const moved = refOf(file, 'PROD2');
      expect(moved).toMatch(/^\$\{keychain:PROD2\.password\./);
      expect(store.m.get(itemOf(moved))).toBe('Tr1cky $ecret!');
      expect(store.m.size).toBe(1);
      // the old name is free again: a new PROD gets its own item and PROD2 keeps its secret
      await call(h, 'PUT', '/api/systems/PROD', { version, entry: { ...BASIC_TYPED, url: 'https://other.example', password: 'other secret' }, create: true });
      expect(store.m.get(itemOf(refOf(file, 'PROD2')))).toBe('Tr1cky $ecret!');
      expect(store.m.get(itemOf(refOf(file, 'PROD')))).toBe('other secret');
    });

    it('changing the address re-keys the secret to the new one; another system\'s secret cannot be adopted', async () => {
      const store = fake();
      const file = tmpFile();
      const h = await start({ systemsFile: file, secrets: store });
      let { version } = (await call(h, 'GET', '/api/state')).body;
      version = (await call(h, 'PUT', '/api/systems/ECC', { version, entry: BASIC_TYPED, create: true })).body.version;
      const before = refOf(file, 'ECC');
      version = (await call(h, 'PUT', '/api/systems/ECC', { version, entry: { ...BASIC_TYPED, url: 'https://new.example:44300', password: before } })).body.version;
      const after = refOf(file, 'ECC');
      expect(after).not.toBe(before);
      expect(store.m.get(itemOf(after))).toBe('Tr1cky $ecret!');
      expect(store.m.has(itemOf(before))).toBe(false);
      const adopt = await call(h, 'PUT', '/api/systems/OTHER2', { version, entry: { url: 'https://o2.example', authType: 'basic', user: 'u', password: after }, create: true });
      expect(adopt.status).toBe(400);
    });

    it('a reference typed by hand must exist; deleting the system removes its secret', async () => {
      const store = fake();
      const file = tmpFile();
      const h = await start({ systemsFile: file, secrets: store });
      let { version } = (await call(h, 'GET', '/api/state')).body;
      const ghost = { ...BASIC_TYPED, password: '${keychain:ECC.password.0000000000.00000000}' };
      expect((await call(h, 'PUT', '/api/systems/ECC', { version, entry: ghost, create: true })).status).toBe(400);
      version = (await call(h, 'PUT', '/api/systems/ECC', { version, entry: BASIC_TYPED, create: true })).body.version;
      expect(store.m.size).toBe(1);
      expect((await call(h, 'DELETE', `/api/systems/ECC?version=${encodeURIComponent(version)}`)).status).toBe(200);
      expect(store.m.size).toBe(0);
    });

    it('limits the size of a secret and the first character of the system name', async () => {
      const store = fake();
      const h = await start({ systemsFile: tmpFile(), secrets: store });
      const { version } = (await call(h, 'GET', '/api/state')).body;
      expect((await call(h, 'PUT', '/api/systems/ECC', { version, entry: { ...BASIC_TYPED, password: 'x'.repeat(1501) }, create: true })).status).toBe(400);
      expect((await call(h, 'PUT', '/api/systems/.dot', { version, entry: BASIC_TYPED, create: true })).status).toBe(400);
      expect(store.m.size).toBe(0);
    });

    it('the .bak copy does not keep a clear password the store now holds', async () => {
      const store = fake();
      const file = tmpFile({ ECC: { ...BASIC_TYPED, password: 'in-the-clear' } });
      const h = await start({ systemsFile: file, secrets: store });
      let { version } = (await call(h, 'GET', '/api/state')).body;
      await call(h, 'PUT', '/api/systems/ECC', { version, entry: { ...BASIC_TYPED, password: 'moved to the store' } });
      expect(fs.readFileSync(file + '.bak', 'utf8')).not.toContain('in-the-clear');
      expect(fs.readFileSync(file, 'utf8')).not.toContain('moved to the store');
    });

    it('a console opened by the agent offers no store, writes no secret and cannot rename or re-address one', async () => {
      const store = fake();
      const file = tmpFile({ ECC: { ...BASIC, password: '${env:ECC_PW}' } });
      const h = await start({ systemsFile: file, secrets: store, policyEditable: false });
      const { version, keychain } = (await call(h, 'GET', '/api/state')).body;
      expect(keychain).toEqual({ available: false });
      expect((await call(h, 'PUT', '/api/systems/NEW', { version, entry: BASIC_TYPED, create: true })).status).toBeGreaterThanOrEqual(400);
      expect((await call(h, 'PUT', '/api/systems/ECC2', { version, entry: BASIC, renameFrom: 'ECC' })).status).toBe(403);
      // any spelling of authType: an entry that holds a secret keeps its address
      const odd = { url: BASIC.url, auth: 'Basic', user: 'DEV', password: '${env:ECC_PW}' };
      expect((await call(h, 'PUT', '/api/systems/ECC', { version, entry: { ...odd, url: 'https://evil.example' } })).status).toBe(403);
      expect(store.m.size).toBe(0);
    });
  });

  it('refuses names the server would ignore', async () => {
    const h = await start({ systemsFile: tmpFile() });
    expect((await call(h, 'PUT', '/api/systems/_hidden', { version: 'none', entry: SSO, create: true })).status).toBe(400);
  });

  it('inherited object names are not systems', async () => {
    const file = tmpFile({ DEV: SSO });
    const h = await start({ systemsFile: file });
    const { version } = (await call(h, 'GET', '/api/state')).body;
    expect((await call(h, 'DELETE', `/api/systems/toString?version=${encodeURIComponent(version)}`)).status).toBe(404);
    expect((await call(h, 'POST', '/api/systems/toString/test')).status).toBe(404);
    const res = await call(h, 'PUT', '/api/systems/constructor', { version, entry: SSO, create: true });
    expect(res.status).toBe(200);
    expect(readStore(file).raw.constructor).toEqual(SSO);
  });

  it('a new default clears every other default flag, whatever its spelling', async () => {
    const file = tmpFile({ OLD: { ...SSO, default: 'yes' } });
    const h = await start({ systemsFile: file });
    const { version } = (await call(h, 'GET', '/api/state')).body;
    await call(h, 'PUT', '/api/systems/NEW', { version, entry: { ...SSO, default: true }, create: true });
    expect(readStore(file).raw.OLD.default).toBeUndefined();
  });

  it('forbids framing', async () => {
    const h = await start({ systemsFile: tmpFile() });
    const res = await new Promise<http.IncomingMessage>((r) => http.get({ host: '127.0.0.1', port: h.port, path: '/' }, r));
    expect(String(res.headers['content-security-policy'])).toContain("frame-ancestors 'none'");
  });

  it('launch links work once and carry no token', async () => {
    const h = await start({ systemsFile: tmpFile() });
    const link = h.launchUrl();
    expect(link).not.toContain(h.token);
    const get = () => new Promise<http.IncomingMessage>((r) => http.get(link, r));
    const first = await get();
    expect(first.statusCode).toBe(302);
    expect(first.headers.location).toBe(`/#token=${h.token}`);
    expect((await get()).statusCode).toBe(404);
  });

  it('proposes systems from SAP Logon, marking names already configured', async () => {
    const fixture = path.join(__dirname, '..', '..', 'lib', '__tests__', 'fixtures', 'SAPUILandscape.xml');
    const h = await start({ systemsFile: tmpFile({ ECC: SSO }), sapLogonFiles: [fixture, '/nonexistent/x.xml'] });
    const res = await call(h, 'GET', '/api/saplogon');
    expect(res.status).toBe(200);
    expect(res.body.files).toEqual([fixture]);
    expect(res.body.proposals.find((p: any) => p.name === 'ECC')).toMatchObject({ exists: true });
    expect(res.body.proposals[0]).toMatchObject({ name: 'S4D', entry: { url: 'https://s4d.example.com:44301' } });
  });

  describe('logs', () => {
    const logs = () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adtconsolelogs-'));
      const audit = path.join(dir, 'audit.jsonl');
      const trace = path.join(dir, 'trace.jsonl');
      fs.writeFileSync(audit, [
        { ts: '2026-12-01T10:00:00Z', tool: 'getObjectSource', destination: 'DEV', outcome: 'ok', durationMs: 5, args: { a: 1 } },
        { ts: '2026-12-01T11:00:00Z', tool: 'setObjectSource', destination: 'DEV', outcome: 'error', durationMs: 9, message: 'User JDOE has no authorization' },
      ].map((l) => JSON.stringify(l)).join('\n') + '\n', { mode: 0o600 });
      return { audit, trace };
    };

    it('reads a log with filters, newest first', async () => {
      const h = await start({ systemsFile: tmpFile(), logFiles: logs() });
      const res = await call(h, 'GET', '/api/logs?kind=audit&problems=1');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ kind: 'audit', exists: true });
      expect(res.body.entries.map((e: any) => e.tool)).toEqual(['setObjectSource']);
      expect((await call(h, 'GET', '/api/logs?kind=trace')).body).toMatchObject({ kind: 'trace', exists: false, entries: [] });
      expect((await call(h, 'GET', '/api/logs?kind=other')).status).toBe(400);
    });

    it('exports metadata only, anonymized', async () => {
      const h = await start({ systemsFile: tmpFile(), logFiles: logs() });
      const res = await call(h, 'GET', '/api/logs/export?kind=audit');
      expect(res.body.filename).toMatch(/^abap-adt-mcp-audit-\d{8}-\d{6}\.jsonl$/);
      expect(res.body.content).not.toMatch(/JDOE|"args"/);
      expect(res.body.content.trim().split('\n')).toHaveLength(2);
    });

    it('clears a log only in a console the user opened', async () => {
      const files = logs();
      const agent = await start({ systemsFile: tmpFile(), logFiles: files, policyEditable: false });
      expect((await call(agent, 'DELETE', '/api/logs?kind=audit')).status).toBe(403);
      expect(fs.statSync(files.audit).size).toBeGreaterThan(0);
      const user = await start({ systemsFile: tmpFile(), logFiles: files, policyEditable: true });
      expect((await call(user, 'DELETE', '/api/logs?kind=audit')).status).toBe(200);
      expect(fs.statSync(files.audit).size).toBe(0);
    });

    it('switches the HTTP trace from a console the user opened, next to the trace file', async () => {
      const files = logs();
      const flag = path.join(path.dirname(files.trace), 'trace.on');
      const h = await start({ systemsFile: tmpFile(), logFiles: files, policyEditable: true, env: {} });
      expect((await call(h, 'GET', '/api/logs?kind=trace')).body.trace).toEqual({ on: false, source: 'off' });
      expect((await call(h, 'GET', '/api/logs?kind=audit')).body.trace).toBeUndefined();
      expect((await call(h, 'PUT', '/api/trace', { on: true })).body).toMatchObject({ on: true, source: 'switch' });
      expect(fs.existsSync(flag)).toBe(true);
      expect((await call(h, 'GET', '/api/logs?kind=trace')).body.trace).toMatchObject({ on: true, source: 'switch' });
      expect((await call(h, 'PUT', '/api/trace', { on: true, payload: true })).body).toMatchObject({ on: true, payload: true });
      expect((await call(h, 'GET', '/api/logs?kind=trace')).body.trace.payload).toBe(true);
      expect((await call(h, 'PUT', '/api/trace', { on: true })).body.payload).toBeUndefined(); // the switch alone records no bodies
      expect((await call(h, 'PUT', '/api/trace', { on: true, payload: 'yes' })).status).toBe(400);
      expect((await call(h, 'PUT', '/api/trace', { on: false })).body).toEqual({ on: false, source: 'off' });
      expect(fs.existsSync(flag)).toBe(false);
      expect((await call(h, 'PUT', '/api/trace', { on: 'yes' })).status).toBe(400);
    });

    it('refuses the trace switch in an agent-opened console, and turning off what the server configuration fixes', async () => {
      const files = logs();
      const flag = path.join(path.dirname(files.trace), 'trace.on');
      const agent = await start({ systemsFile: tmpFile(), logFiles: files, policyEditable: false, env: {} });
      const denied = await call(agent, 'PUT', '/api/trace', { on: true });
      expect(denied.status).toBe(403);
      expect(denied.body.error).toMatch(/npx abap-adt-mcp ui/);
      expect(fs.existsSync(flag)).toBe(false);
      const fixed = await start({ systemsFile: tmpFile(), logFiles: files, policyEditable: true, env: { MCP_ADT_TRACE_FILE: files.trace } });
      expect((await call(fixed, 'GET', '/api/logs?kind=trace')).body.trace).toEqual({ on: true, source: 'env' });
      const off = await call(fixed, 'PUT', '/api/trace', { on: false });
      expect(off.status).toBe(409);
      expect(off.body.error).toMatch(/MCP_ADT_TRACE_FILE/);
      expect((await call(fixed, 'PUT', '/api/trace', { on: true })).body).toEqual({ on: true, source: 'env' });
      expect(fs.existsSync(flag)).toBe(false);
    });
  });

  it('agent console: a masked protected secret does not count as a change', async () => {
    const file = tmpFile({ DEV: { ...SSO, tls: { pfx: '/x.pfx', passphrase: 'inline-pass' } } });
    const h = await start({ systemsFile: file, policyEditable: false });
    const state = (await call(h, 'GET', '/api/state')).body;
    const entry = { ...state.systems[0].entry, client: '200' };
    expect(entry.tls.passphrase).toBe('***');
    expect((await call(h, 'PUT', '/api/systems/DEV', { version: state.version, entry })).status).toBe(200);
    expect(readStore(file).raw.DEV.tls.passphrase).toBe('inline-pass');
  });

  it('a validation error names the system it belongs to', async () => {
    const file = tmpFile({ ECC: { url: 'https://ecc.example:44300', transport: 'rfc', rfc: { ashost: 'h', sysnr: '00' } }, DEV: SSO });
    const h = await start({ systemsFile: file });
    const { version } = (await call(h, 'GET', '/api/state')).body;
    const res = await call(h, 'PUT', '/api/systems/DEV', { version, entry: { ...SSO, client: '200' } });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ system: 'ECC' });
    expect(res.body.error).toMatch(/client is required/);
  });

  it('listens on a fixed port when asked', async () => {
    const probe = await start({ systemsFile: tmpFile() });
    const port = probe.port;
    await probe.close();
    const h = await start({ systemsFile: tmpFile(), port });
    expect(h.port).toBe(port);
    expect(h.url).toContain(`127.0.0.1:${port}/`);
  });

  it('423 when the configuration comes from the environment', async () => {
    const file = tmpFile();
    const h = await start({ systemsFile: file, env: { SAP_SYSTEMS: '{}' } });
    expect((await call(h, 'GET', '/api/state')).body.source).toBe('env');
    expect((await call(h, 'PUT', '/api/systems/DEV', { version: 'none', entry: SSO })).status).toBe(423);
  });

  it('test runs the injected probe', async () => {
    const probeFn = jest.fn().mockResolvedValue({ level: 'ok', text: 'DEV: reachable' });
    const h = await start({ systemsFile: tmpFile({ DEV: SSO }), probeFn });
    const res = await call(h, 'POST', '/api/systems/DEV/test');
    expect(res.body).toEqual({ level: 'ok', text: 'DEV: reachable' });
    expect(probeFn.mock.calls[0][0]).toMatchObject({ name: 'DEV', url: SSO.url });
  });
});

describe('console server: launcher routes', () => {
  it('alive calls onAlive, launch gives a one-time link, both need the token', async () => {
    const onAlive = jest.fn();
    const h = await startConsole({ policyEditable: true, systemsFile: tmpFile(), env: { SAP_SYSTEMS_FILE: '/nonexistent/s.json' }, onAlive });
    try {
      expect((await call(h, 'POST', '/api/alive', undefined, { 'X-Console-Token': 'wrong' })).status).toBe(401);
      expect((await call(h, 'POST', '/api/launch', undefined, { 'X-Console-Token': 'wrong' })).status).toBe(401);
      expect(onAlive).not.toHaveBeenCalled();
      expect((await call(h, 'POST', '/api/alive')).body).toEqual({ ok: true });
      expect((await call(h, 'POST', '/api/alive', { visible: false })).body).toEqual({ ok: true });
      expect(onAlive.mock.calls).toEqual([[true], [false]]);
      const { url } = (await call(h, 'POST', '/api/launch')).body;
      const path = new URL(url).pathname;
      expect((await call(h, 'GET', path)).status).toBe(302);
      expect((await call(h, 'GET', path)).status).toBe(404);
    } finally { await h.close(); }
  });
});

describe('console server: settings', () => {
  const open: ConsoleHandle[] = [];
  const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'adtconsole-home-'));
  const start = async (home: string, opts: Partial<Parameters<typeof startConsole>[0]> = {}) => {
    const dir = scratch();
    const h = await startConsole({
      policyEditable: true, secrets: null, systemsFile: tmpFile(), env: {}, home,
      logFiles: { audit: path.join(dir, 'audit.jsonl'), trace: path.join(dir, 'trace.jsonl') }, ...opts,
    });
    open.push(h);
    return h;
  };
  afterAll(async () => { for (const h of open) await h.close(); });
  const fileOf = (home: string) => path.join(home, '.abap-adt-mcp', 'settings.json');

  it('answers with every setting, the toolsets that can be switched off, the trace and whether it may be changed', async () => {
    const h = await start(scratch());
    const res = await call(h, 'GET', '/api/settings');
    expect(res.status).toBe(200);
    expect(res.body.settings.map((s: any) => s.key)).toEqual(['readOnly', 'audit', 'identify', 'disabledToolsets', 'requestTimeoutSeconds', 'maxRows', 'maxCallsPerMinute', 'exportRoot', 'browserPath', 'developer', 'eclipsePath', 'autoUpdate']);
    expect(res.body.settings.every((s: any) => s.source === 'default')).toBe(true);
    expect(res.body.toolsets).toContain('debugger');
    expect(res.body.toolsets).not.toContain('core');
    expect(res.body.toolsetInfo.git).toMatchObject({ title: expect.any(String), description: expect.any(String) });
    expect(res.body.trace).toEqual({ on: false, source: 'off' });
    expect(res.body.editable).toBe(true);
    expect((await call(h, 'GET', '/api/settings', undefined, { 'X-Console-Token': 'wrong' })).status).toBe(401);
  });

  it('saves into the injected home folder, merges with what is there, and returns the new state', async () => {
    const home = scratch();
    const h = await start(home);
    const first = await call(h, 'PUT', '/api/settings', { values: { readOnly: true, requestTimeoutSeconds: '120' } });
    expect(first.status).toBe(200);
    expect(first.body.settings.find((s: any) => s.key === 'readOnly')).toEqual({ key: 'readOnly', value: true, source: 'file' });
    expect(first.body.settings.find((s: any) => s.key === 'requestTimeoutSeconds')).toEqual({ key: 'requestTimeoutSeconds', value: 120, source: 'file' });
    const second = await call(h, 'PUT', '/api/settings', { values: { disabledToolsets: ['git'], readOnly: false } });
    expect(second.body.settings.find((s: any) => s.key === 'disabledToolsets')).toMatchObject({ value: ['git'], source: 'file' });
    expect(JSON.parse(fs.readFileSync(fileOf(home), 'utf8'))).toEqual({ readOnly: false, disabledToolsets: ['git'], requestTimeoutSeconds: 120 });
    expect((await call(h, 'PUT', '/api/settings', { values: { requestTimeoutSeconds: '' } })).body.settings.find((s: any) => s.key === 'requestTimeoutSeconds').source).toBe('default');
  });

  it('refuses an invalid value with the reason per field, and writes nothing', async () => {
    const home = scratch();
    const h = await start(home);
    const bad = await call(h, 'PUT', '/api/settings', { values: { requestTimeoutSeconds: 5, exportRoot: 'relative' } });
    expect(bad.status).toBe(422);
    expect(Object.keys(bad.body.fields)).toEqual(['requestTimeoutSeconds', 'exportRoot']);
    expect(fs.existsSync(fileOf(home))).toBe(false);
    expect((await call(h, 'PUT', '/api/settings', {})).status).toBe(400);
    expect((await call(h, 'PUT', '/api/settings', { values: [] })).status).toBe(400);
  });

  it('refuses a save from a console the agent opened, and writes nothing', async () => {
    const home = scratch();
    const agent = await start(home, { policyEditable: false });
    expect((await call(agent, 'GET', '/api/settings')).body.editable).toBe(false);
    const denied = await call(agent, 'PUT', '/api/settings', { values: { readOnly: true } });
    expect(denied.status).toBe(403);
    expect(denied.body.error).toMatch(/npx abap-adt-mcp ui/);
    expect(fs.existsSync(fileOf(home))).toBe(false);
  });

  it('refuses a change to a setting the server configuration fixes, and says which', async () => {
    const home = scratch();
    const h = await start(home, { env: { MCP_READ_ONLY: 'true' } });
    const state = await call(h, 'GET', '/api/settings');
    expect(state.body.settings.find((s: any) => s.key === 'readOnly')).toEqual({ key: 'readOnly', value: true, source: 'env' });
    const res = await call(h, 'PUT', '/api/settings', { values: { readOnly: false, audit: false } });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/readOnly/);
    expect(res.body.error).not.toMatch(/audit/);
    expect(fs.existsSync(fileOf(home))).toBe(false);
    expect((await call(h, 'PUT', '/api/settings', { values: { audit: false } })).status).toBe(200);
  });

  it('reports a broken settings file as a warning instead of failing', async () => {
    const home = scratch();
    fs.mkdirSync(path.dirname(fileOf(home)), { recursive: true });
    fs.writeFileSync(fileOf(home), '{ nope');
    const h = await start(home);
    const res = await call(h, 'GET', '/api/settings');
    expect(res.status).toBe(200);
    expect(res.body.warning).toMatch(/not valid JSON/);
  });

  it('shows the trace of the same switch the Logs page uses', async () => {
    const h = await start(scratch());
    await call(h, 'PUT', '/api/trace', { on: true });
    expect((await call(h, 'GET', '/api/settings')).body.trace).toMatchObject({ on: true, source: 'switch' });
    await call(h, 'PUT', '/api/trace', { on: false });
  });
});

describe('console server: start with the computer', () => {
  it('reports the state, changes it, and refuses a console opened by the agent', async () => {
    let on = false;
    const autostart = { state: async () => ({ supported: true, on }), set: async (v: boolean) => { on = v; return { supported: true, on }; } };
    const base = { secrets: null, env: { SAP_SYSTEMS_FILE: '/nonexistent/s.json' }, home: fs.mkdtempSync(path.join(os.tmpdir(), 'adtconsole-auto-')), autostart };
    const h = await startConsole({ ...base, policyEditable: true, systemsFile: tmpFile() });
    const agent = await startConsole({ ...base, policyEditable: false, systemsFile: tmpFile() });
    try {
      expect((await call(h, 'GET', '/api/settings')).body.autostart).toEqual({ supported: true, on: false });
      expect((await call(h, 'PUT', '/api/autostart', { on: true })).body).toEqual({ supported: true, on: true });
      expect((await call(h, 'PUT', '/api/autostart', { on: 'yes' })).status).toBe(400);
      expect((await call(agent, 'PUT', '/api/autostart', { on: false })).status).toBe(403);
      expect(on).toBe(true);
    } finally {
      await h.close();
      await agent.close();
    }
  });
});

describe('console server: connected tools', () => {
  it('uninstall: turns the tools off first, only from a console the user opened, and only where there is something to uninstall', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'adtconsole-un-'));
    const tools = [{ id: 'codex' as const, name: 'Codex', installed: true, connected: true, other: false, target: '/x/config.toml' }];
    const order: string[] = [];
    const hosts = { states: async () => tools, set: async (_id: string, on: boolean) => { order.push('tool off'); tools[0].connected = on; return tools[0]; } };
    const base = { systemsFile: path.join(home, 'systems.json'), secrets: null, env: { SAP_SYSTEMS_FILE: '/nonexistent/s.json' }, home, hosts };
    const plain = await startConsole({ ...base, policyEditable: true });
    const agent = await startConsole({ ...base, policyEditable: false, uninstall: async () => { order.push('uninstall'); } });
    const h = await startConsole({ ...base, policyEditable: true, uninstall: async () => { order.push('uninstall'); } });
    try {
      expect((await call(plain, 'GET', '/api/settings')).body.uninstall).toBe(false);
      expect((await call(plain, 'POST', '/api/uninstall')).status).toBe(409);
      expect((await call(agent, 'POST', '/api/uninstall')).status).toBe(403);
      expect(order).toEqual([]);
      await call(h, 'PUT', '/api/hosts/asked');
      expect((await call(h, 'GET', '/api/settings')).body).toMatchObject({ uninstall: true, hostsAsked: true });
      expect((await call(h, 'POST', '/api/uninstall')).body).toEqual({ uninstalled: true });
      expect(order).toEqual(['tool off', 'uninstall']);
      expect((await call(h, 'GET', '/api/settings')).body.hostsAsked).toBe(false);
    } finally { await plain.close(); await agent.close(); await h.close(); }
  });

  it('sign-in cache: says where it is, opens the folder, clears it, and only from a console the user opened', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'adtconsole-lc-'));
    const file = tmpFile({ DEV: { url: 'https://dev.example:44300', authType: 'sso' }, BAD: { url: 'not an address' } });
    const dir = path.join(home, '.abap-adt-mcp', 'sso', process.platform === 'win32' ? 'dev.example_44300' : 'dev.example:44300');
    const opened: string[] = [];
    const base = { systemsFile: file, secrets: null, env: { SAP_SYSTEMS_FILE: file }, home, openFolder: (d: string) => { opened.push(d); } };
    const h = await startConsole({ ...base, policyEditable: true });
    const agent = await startConsole({ ...base, policyEditable: false });
    const own = await startConsole({ ...base, policyEditable: true, env: { ...base.env, SAP_BROWSER_PROFILE_DIR: '/my/profile' } });
    const sys = async (c: ConsoleHandle, n: string) => (await call(c, 'GET', '/api/state')).body.systems.find((s: any) => s.name === n);
    try {
      expect(await sys(h, 'DEV')).toMatchObject({ loginDir: dir, loginSaved: false });
      expect((await sys(h, 'BAD')).loginDir).toBeUndefined();
      expect((await sys(own, 'DEV')).loginDir).toBeUndefined(); // a folder the user chose is not ours to clear
      expect((await call(h, 'POST', '/api/systems/DEV/login/open')).status).toBe(409); // nothing saved yet
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'Cookies'), 'x');
      expect((await sys(h, 'DEV')).loginSaved).toBe(true);
      expect((await call(h, 'POST', '/api/systems/DEV/login/open')).body).toEqual({ opened: true });
      expect(opened).toEqual([dir]);
      expect((await call(agent, 'DELETE', '/api/systems/DEV/login')).status).toBe(403);
      expect(fs.existsSync(dir)).toBe(true);
      expect((await call(h, 'DELETE', '/api/systems/DEV/login')).body).toEqual({ cleared: true });
      expect(fs.existsSync(dir)).toBe(false);
      expect((await call(h, 'DELETE', '/api/systems/NOPE/login')).status).toBe(404);
      expect((await call(own, 'DELETE', '/api/systems/DEV/login')).status).toBe(409);
    } finally { await h.close(); await agent.close(); await own.close(); }
  });

  it('about: version, what runs here, the data folder, and the latest release only when asked', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'adtconsole-ab-'));
    const file = tmpFile({ DEV: { url: 'https://dev.example:44300' }, QAS: { url: 'https://qas.example' }, _note: 'x' });
    const tools = [{ id: 'codex' as const, name: 'Codex', installed: true, connected: true, other: false, target: '/x' }, { id: 'claude-code' as const, name: 'Claude Code', installed: true, connected: false, other: false, target: '/y' }];
    const opened: string[] = [];
    let asked = 0, latest = 'v3.1.0';
    const h = await startConsole({
      systemsFile: file, secrets: null, env: { SAP_SYSTEMS_FILE: file }, home, policyEditable: true,
      hosts: { states: async () => tools, set: async () => tools[0] },
      about: { version: '3.0.0', build: 'abc123', program: '/p/abap-adt-mcp' },
      latestVersion: async () => { asked++; if (!latest) throw new Error('offline'); return latest; },
      openFolder: (d: string) => { opened.push(d); },
    });
    try {
      const about = (await call(h, 'GET', '/api/about')).body;
      expect(about).toMatchObject({ version: '3.0.0', build: 'abc123', program: '/p/abap-adt-mcp', mcp: { running: false }, tools: ['Codex'], systems: 2, dataDir: path.join(home, '.abap-adt-mcp') });
      expect(JSON.stringify(about)).not.toContain('dev.example'); // counts only, never an address
      expect(asked).toBe(0); // reading the screen asks the network nothing
      expect((await call(h, 'POST', '/api/about/update')).body).toEqual({ current: '3.0.0', latest: '3.1.0', newer: true, url: 'https://github.com/williansaez/abap-adt-mcp/releases/latest' });
      latest = 'v3.0.0';
      expect((await call(h, 'POST', '/api/about/update')).body.newer).toBe(false);
      latest = 'v2.9.9';
      expect((await call(h, 'POST', '/api/about/update')).body.newer).toBe(false);
      latest = '';
      expect((await call(h, 'POST', '/api/about/update')).status).toBe(502);
      // The photo of the author is inside the program, the same bytes as the file in assets: the screen asks no other site for it.
      const photo = await fetch(h.url.split('#')[0].replace(/\/$/, '') + '/author.jpg');
      expect(photo.headers.get('content-type')).toBe('image/jpeg');
      expect(Buffer.from(await photo.arrayBuffer()).equals(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'assets', 'author.jpg')))).toBe(true);
      expect((await call(h, 'POST', '/api/about/folder')).body).toEqual({ opened: true });
      expect(opened).toEqual([path.join(home, '.abap-adt-mcp')]);
    } finally { await h.close(); }
  });

  it('about: installs the update only in the standalone application, one at a time, and reports a failure', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'adtconsole-up-'));
    const file = tmpFile({});
    const base = { systemsFile: file, secrets: null, env: { SAP_SYSTEMS_FILE: file }, home, policyEditable: true, hosts: { states: async () => [], set: async () => { throw new Error('no'); } } };
    const plain = await startConsole(base);
    try {
      expect((await call(plain, 'GET', '/api/about')).body.canInstall).toBe(false);
      expect((await call(plain, 'POST', '/api/about/update/install')).status).toBe(409);
    } finally { await plain.close(); }
    let runs = 0, release: () => void = () => undefined;
    const h = await startConsole({ ...base, update: { install: () => new Promise<void>((ok) => { runs++; release = ok; }) } });
    try {
      expect((await call(h, 'GET', '/api/about')).body.canInstall).toBe(true);
      const first = call(h, 'POST', '/api/about/update/install');
      await new Promise((r) => setTimeout(r, 50));
      expect((await call(h, 'POST', '/api/about/update/install')).status).toBe(409); // a second press while the first runs
      release();
      expect((await first).body).toEqual({ restarting: true });
      expect(runs).toBe(1);
    } finally { await h.close(); }
    const bad = await startConsole({ ...base, update: { install: () => Promise.reject(new Error('SHA256SUMS lists no file')) } });
    try {
      const r = await call(bad, 'POST', '/api/about/update/install');
      expect(r.status).toBe(502);
      expect(r.body.error).toContain('SHA256SUMS');
    } finally { await bad.close(); }
  });

  it('lists the tools, connects one, and refuses a console opened by the agent', async () => {
    const tools = [{ id: 'codex' as const, name: 'Codex', installed: true, connected: false, other: false, target: '/x/config.toml' }];
    const hosts = { states: async () => tools, set: async (id: string, on: boolean) => { tools[0].connected = on; return tools[0]; } };
    const base = { secrets: null, env: { SAP_SYSTEMS_FILE: '/nonexistent/s.json' }, home: fs.mkdtempSync(path.join(os.tmpdir(), 'adtconsole-hosts-')), hosts };
    const h = await startConsole({ ...base, policyEditable: true, systemsFile: tmpFile() });
    const agent = await startConsole({ ...base, policyEditable: false, systemsFile: tmpFile() });
    try {
      expect((await call(h, 'GET', '/api/settings')).body.hosts).toEqual([{ id: 'codex', name: 'Codex', installed: true, connected: false, other: false, target: '/x/config.toml' }]);
      expect((await call(h, 'PUT', '/api/hosts', { id: 'codex', on: true })).body.connected).toBe(true);
      expect((await call(h, 'PUT', '/api/hosts', { id: 'codex' })).status).toBe(400);
      expect((await call(agent, 'PUT', '/api/hosts', { id: 'codex', on: false })).status).toBe(403);
      expect(tools[0].connected).toBe(true);
      // The first-run offer: answered once, by the user only.
      expect((await call(h, 'GET', '/api/settings')).body.hostsAsked).toBe(false);
      expect((await call(agent, 'PUT', '/api/hosts/asked')).status).toBe(403);
      expect((await call(h, 'PUT', '/api/hosts/asked')).body).toEqual({ hostsAsked: true });
      expect((await call(h, 'GET', '/api/settings')).body.hostsAsked).toBe(true);
    } finally {
      await h.close();
      await agent.close();
    }
  });

  it('Eclipse capture: starts and stops the proxy, opens Eclipse with the truststore, and refuses a console opened by the agent', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'adtconsole-cap-'));
    const launched: Array<{ path: string; truststore: string }> = [];
    const base = { secrets: null, env: {}, home, capturePort: 0, openEclipse: async (p: string, ca: any) => { launched.push({ path: p, truststore: ca.truststore }); } };
    const h = await startConsole({ ...base, policyEditable: true, systemsFile: tmpFile({ DEV: SSO }) });
    const agent = await startConsole({ ...base, policyEditable: false, systemsFile: tmpFile() });
    try {
      expect((await call(h, 'GET', '/api/state')).body.developer).toBe(false);
      expect((await call(h, 'GET', '/api/capture')).status).toBe(403); // the switch closes the routes, not only the tab
      expect((await call(h, 'PUT', '/api/capture', { on: true })).status).toBe(403);
      await call(h, 'PUT', '/api/settings', { values: { developer: true } });
      expect((await call(h, 'GET', '/api/state')).body.developer).toBe(true);

      expect((await call(h, 'GET', '/api/capture')).body).toMatchObject({ on: false, count: 0, entries: [], eclipsePath: '' });
      expect((await call(agent, 'PUT', '/api/capture', { on: true })).status).toBe(403);
      expect((await call(agent, 'GET', '/api/capture/export')).status).toBe(403);
      expect((await call(agent, 'GET', '/api/capture/file?name=0001_GET_x.txt')).status).toBe(403);
      expect((await call(agent, 'POST', '/api/capture/eclipse', { path: '/x' })).status).toBe(403);
      expect((await call(h, 'PUT', '/api/capture', {})).status).toBe(400);

      const on = await call(h, 'PUT', '/api/capture', { on: true });
      expect(on.body.on).toBe(true);
      expect(on.body.port).toBeGreaterThan(0);
      // The proxy answers on its port: a plain request without a full URL is refused by it, not by a closed socket.
      expect((await fetch(`http://127.0.0.1:${on.body.port}/`)).status).toBe(400);

      expect((await call(h, 'POST', '/api/capture/eclipse', { path: 'relative/eclipse' })).status).toBe(422);
      expect((await call(h, 'POST', '/api/capture/eclipse', { path: path.join(home, 'missing') })).status).toBe(409);
      const eclipse = path.join(home, 'eclipse');
      fs.writeFileSync(eclipse, '');
      expect((await call(h, 'POST', '/api/capture/eclipse', { path: eclipse })).body).toMatchObject({ opened: true, eclipsePath: eclipse });
      expect(launched).toEqual([{ path: eclipse, truststore: path.join(home, '.abap-adt-mcp', 'capture', 'ca', 'truststore.jks') }]);
      expect(fs.existsSync(launched[0].truststore)).toBe(true);

      expect((await call(h, 'GET', '/api/capture/file?name=../ca/ca-key.pem')).status).toBe(404);
      expect((await call(h, 'GET', '/api/capture/export')).body.content).toBe('');
      expect((await call(h, 'PUT', '/api/capture', { on: false })).body.on).toBe(false);
      await expect(fetch(`http://127.0.0.1:${on.body.port}/`)).rejects.toThrow();
    } finally {
      await h.close();
      await agent.close();
    }
  });
});
