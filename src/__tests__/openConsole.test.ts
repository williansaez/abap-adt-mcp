/**
 * openConsole opens the local console in the user's browser and never hands
 * the URL or its token to the agent; that console cannot change policies.
 */
import http from 'http';

jest.mock('puppeteer-core', () => ({}));
jest.mock('../lib/openBrowser', () => ({ openBrowser: jest.fn() }));
delete process.env.SAP_SYSTEMS;
delete process.env.SAP_URL;
process.env.SAP_SYSTEMS_FILE = '/nonexistent/abap-adt-mcp/systems.json';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { AbapAdtServer } = require('../index');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { openBrowser } = require('../lib/openBrowser');

const getState = (url: string): Promise<any> => new Promise((resolve, reject) => {
  const u = new URL(url);
  const token = new URLSearchParams(u.hash.slice(1)).get('token') || '';
  http.get({ host: u.hostname, port: u.port, path: '/api/state', headers: { 'X-Console-Token': token } }, (res) => {
    let t = '';
    res.on('data', (c) => { t += c; });
    res.on('end', () => resolve(JSON.parse(t)));
  }).on('error', reject);
});

describe('openConsole', () => {
  let server: any;
  beforeAll(() => { jest.spyOn(console, 'error').mockImplementation(() => undefined); server = new AbapAdtServer(); });
  afterAll(async () => { await server.close(); });

  it('is listed even in setup mode, without a destination parameter', () => {
    const tool = server.getToolCatalog().find((t: any) => t.name === 'openConsole');
    expect(tool).toBeDefined();
    expect(tool.inputSchema.properties.destination).toBeUndefined();
  });

  it('opens the browser and returns no URL or token', async () => {
    const res = await server.dispatch('openConsole', {}, () => undefined);
    const text = res.content[0].text;
    expect(text).not.toMatch(/127\.0\.0\.1|token|#/);
    expect(JSON.parse(text)).toMatchObject({ opened: true });
    expect(openBrowser).toHaveBeenCalledTimes(1);
    expect(openBrowser.mock.calls[0][0]).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#token=/);
  });

  it('reuses the same console and keeps policies read-only', async () => {
    await server.dispatch('openConsole', {}, () => undefined);
    expect(openBrowser.mock.calls[1][0]).toBe(openBrowser.mock.calls[0][0]);
    expect((await getState(openBrowser.mock.calls[0][0])).policyEditable).toBe(false);
  });
});
