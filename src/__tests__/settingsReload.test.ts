/**
 * Saving the console's Settings screen reaches the running server without a restart.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

jest.mock('puppeteer-core', () => ({}));
const VARS = ['SAP_SYSTEMS', 'SAP_URL', 'MCP_READ_ONLY', 'MCP_AUDIT_FILE', 'MCP_DISABLED_TOOLSETS', 'MCP_TOOLSETS', 'SAP_REQUEST_TIMEOUT_SECONDS'];
for (const v of VARS) delete process.env[v];
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'adtsettings-'));
const systems = path.join(home, 'systems.json');
fs.writeFileSync(systems, JSON.stringify({ DEV: { url: 'https://dev.example:44300' } }), { mode: 0o600 });
process.env.SAP_SYSTEMS_FILE = systems;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { AbapAdtServer } = require('../index');

const save = (values: unknown) => {
  fs.mkdirSync(path.join(home, '.abap-adt-mcp'), { recursive: true });
  fs.writeFileSync(path.join(home, '.abap-adt-mcp', 'settings.json'), JSON.stringify(values), { mode: 0o600 });
};

describe('settings reload', () => {
  let server: any;
  beforeAll(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    server = new AbapAdtServer();
    server.home = home;
    server.sendToolListChanged = jest.fn();
  });
  afterAll(async () => {
    await server.close();
    for (const v of [...VARS, 'SAP_SYSTEMS_FILE']) delete process.env[v];
  });

  it('applies read-only, audit off and a disabled toolset at once', async () => {
    expect(server.toolsets.active).toContain('git');
    expect(server.audit.enabled).toBe(true);
    save({ readOnly: true, audit: false, disabledToolsets: ['git'] });
    await server.reloadSettings();
    expect(process.env.MCP_READ_ONLY).toBe('true');
    expect(server.systems.get('DEV').policy.readOnly).toBe(true);
    expect(server.audit.enabled).toBe(false);
    expect(server.toolsets.active).not.toContain('git');
    expect(server.sendToolListChanged).toHaveBeenCalled();
  });

  it('takes them back when the settings are cleared, read-only only once the user saved it in their console', async () => {
    save({});
    await server.reloadSettings();
    expect(process.env.MCP_READ_ONLY).toBeUndefined();
    // The file alone does not lift a restriction of a running server (src/lib/policyFloor.ts).
    expect(server.systems.get('DEV').policy.readOnly).toBe(true);
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    require('../lib/policyFloor').holdPolicies(require('../lib/systems').readSystems(), true);
    await server.reloadSystems();
    expect(server.systems.get('DEV').policy?.readOnly ?? false).toBe(false);
    expect(server.audit.enabled).toBe(true);
    expect(server.toolsets.active).toContain('git');
  });

  it('a new time limit closes the open destinations so the next call reconnects with it', async () => {
    const dest = { system: { name: 'DEV', url: 'https://dev.example:44300', authType: 'sso' }, adtClient: { loggedin: false, dropSession: jest.fn() }, httpsAgent: { destroy: jest.fn() }, queue: Promise.resolve() };
    server.pool.set('DEV', dest);
    save({ requestTimeoutSeconds: 120 });
    await server.reloadSettings();
    expect(server.requestTimeoutMs).toBe(120_000);
    expect(server.pool.has('DEV')).toBe(false);
    expect(dest.httpsAgent.destroy).toHaveBeenCalled();
  });
});
