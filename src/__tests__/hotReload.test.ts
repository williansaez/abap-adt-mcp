/**
 * Hot reload: saving the systems file reaches the running server without a
 * restart; only the destinations that changed lose their connections.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

jest.mock('puppeteer-core', () => ({}));
delete process.env.SAP_SYSTEMS;
delete process.env.SAP_URL;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adtreload-'));
const file = path.join(dir, 'systems.json');
process.env.SAP_SYSTEMS_FILE = file;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { AbapAdtServer } = require('../index');

const write = (obj: unknown) => {
  fs.writeFileSync(file, JSON.stringify(obj), { mode: 0o600 });
};
const fakeDest = (url: string) => ({
  system: { name: 'x', url, authType: 'sso' },
  adtClient: { loggedin: false, dropSession: jest.fn() },
  httpsAgent: { destroy: jest.fn() },
  queue: Promise.resolve() as Promise<unknown>,
});
const text = (r: any) => JSON.parse(r.content[0].text);

describe('hot reload', () => {
  let server: any;
  beforeAll(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    server = new AbapAdtServer();
    server.sendToolListChanged = jest.fn();
  });
  afterAll(async () => { await server.close(); });

  it('leaves setup mode when the first system is saved', async () => {
    expect(server.getToolCatalog().length).toBeLessThanOrEqual(3);
    write({ DEV: { url: 'https://dev.example:44300' } });
    const res = await server.reloadSystems();
    expect(res).toEqual({ added: ['DEV'], changed: [], removed: [] });
    expect(server.getToolCatalog().length).toBeGreaterThan(3);
    expect(server.sendToolListChanged).toHaveBeenCalled();
  });

  it('keeps the previous configuration when the file is invalid', async () => {
    fs.writeFileSync(file, '{ nope');
    const res = await server.reloadSystems();
    expect(res.error).toMatch(/JSON/);
    const systems = text(await server.dispatch('listSystems', {}, () => undefined));
    expect(systems.systems.map((s: any) => s.destination)).toEqual(['DEV']);
  });

  it('closes only the destinations that changed', async () => {
    write({ DEV: { url: 'https://dev.example:44300' }, QAS: { url: 'https://qas.example:44300' } });
    await server.reloadSystems();
    const dev = fakeDest('https://dev.example:44300');
    const qas = fakeDest('https://qas.example:44300');
    server.pool.set('DEV', dev);
    server.pool.set('QAS', qas);
    write({ DEV: { url: 'https://dev.example:44300' }, QAS: { url: 'https://qas2.example:44300' } });
    const res = await server.reloadSystems();
    expect(res).toEqual({ added: [], changed: ['QAS'], removed: [] });
    expect(qas.httpsAgent.destroy).toHaveBeenCalled();
    expect(dev.httpsAgent.destroy).not.toHaveBeenCalled();
    expect(server.pool.has('QAS')).toBe(false);
    expect(server.pool.get('DEV')).toBe(dev);
  });

  it("moving the default flag alone does not retire any destination", async () => {
    write({ DEV: { url: "https://dev.example:44300", default: true }, QAS: { url: "https://qas3.example:44300" } });
    await server.reloadSystems();
    const dev = fakeDest("https://dev.example:44300");
    const qas = fakeDest("https://qas3.example:44300");
    server.pool.set("DEV", dev);
    server.pool.set("QAS", qas);
    write({ DEV: { url: "https://dev.example:44300" }, QAS: { url: "https://qas3.example:44300", default: true } });
    const res = await server.reloadSystems();
    expect(res).toEqual({ added: [], changed: [], removed: [] });
    expect(server.pool.get("DEV")).toBe(dev);
    expect(server.pool.get("QAS")).toBe(qas);
    expect(dev.httpsAgent.destroy).not.toHaveBeenCalled();
  });

  it('new calls get the new configuration at once; the old one closes after its queue drains', async () => {
    write({ DEV: { url: 'https://dev.example:44300' }, QAS: { url: 'https://qas2.example:44300' } });
    await server.reloadSystems();
    const qas = fakeDest('https://qas2.example:44300');
    let finish: () => void = () => undefined;
    qas.queue = new Promise<void>((r) => { finish = r; });
    server.pool.set('QAS', qas);
    write({ DEV: { url: 'https://dev.example:44300' }, QAS: { url: 'https://qas3.example:44300' } });
    const pending = server.reloadSystems();
    await new Promise((r) => setTimeout(r, 100));
    expect(server.pool.get('QAS')).toBeUndefined();
    expect(qas.httpsAgent.destroy).not.toHaveBeenCalled();
    finish();
    const res = await pending;
    expect(res.changed).toEqual(['QAS']);
    expect(qas.httpsAgent.destroy).toHaveBeenCalled();
  });
});
