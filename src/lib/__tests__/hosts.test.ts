import fs from 'fs';
import os from 'os';
import path from 'path';
import { hostStates, setHost, codexWith, codexWithout, HOST_ENTRY } from '../hosts';
import { Runner } from '../shortcuts';

const self = { command: '/Apps/ABAP ADT MCP.app/Contents/Resources/abap-adt-mcp', args: ['connect'] };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'adthosts-'));
const state = async (o: any, id: string) => (await hostStates(o)).find((h) => h.id === id)!;

describe('connected tools', () => {
  it('Claude Desktop: connects, keeps the earlier entry and the other servers, and puts the earlier entry back', async () => {
    const home = tmp();
    const file = path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const old = { command: 'npx', args: ['-y', 'abap-adt-mcp'], env: { SAP_SYSTEMS_FILE: '/x/systems.json' } };
    fs.writeFileSync(file, JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' }, [HOST_ENTRY]: old } }));
    const o = { home, platform: 'darwin' as const, self, find: () => undefined };
    expect(await state(o, 'claude-desktop')).toMatchObject({ installed: true, connected: false, other: true });

    expect(await setHost('claude-desktop', true, o)).toMatchObject({ connected: true, other: false });
    const on = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(on.mcpServers[HOST_ENTRY]).toEqual({ command: self.command, args: ['connect'] });
    expect(on.mcpServers.other).toEqual({ command: 'x' });
    expect(on.theme).toBe('dark');
    expect(JSON.parse(fs.readFileSync(file + '.bak', 'utf8')).mcpServers[HOST_ENTRY]).toEqual(old);

    expect(await setHost('claude-desktop', false, o)).toMatchObject({ connected: false, other: true });
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).mcpServers[HOST_ENTRY]).toEqual(old);
  });

  it('Claude Desktop: a file that is not JSON is left alone', async () => {
    const home = tmp();
    const file = path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{ broken');
    await expect(setHost('claude-desktop', true, { home, platform: 'darwin', self, find: () => undefined })).rejects.toThrow(/not valid JSON/);
    expect(fs.readFileSync(file, 'utf8')).toBe('{ broken');
  });

  it('Codex: adds and removes only its own table', async () => {
    const before = 'model = "x"\n\n[mcp_servers.other]\ncommand = "y"\n\n[profiles.a]\nk = 1\n';
    const withUs = codexWith(before, self);
    expect(withUs).toContain(`[mcp_servers.${HOST_ENTRY}]\ncommand = '${self.command}'\nargs = ['connect']`);
    expect(withUs).toContain('[mcp_servers.other]\ncommand = "y"');
    expect(codexWith(withUs, self)).toBe(withUs); // connecting twice changes nothing
    expect(codexWithout(withUs).text.trim()).toBe(before.trim());

    const home = tmp();
    fs.mkdirSync(path.join(home, '.codex'));
    fs.writeFileSync(path.join(home, '.codex', 'config.toml'), before);
    const o = { home, platform: 'darwin' as const, self, find: () => undefined };
    expect(await setHost('codex', true, o)).toMatchObject({ connected: true });
    expect(await setHost('codex', false, o)).toMatchObject({ connected: false, other: false });
    expect(fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8').trim()).toBe(before.trim());
  });

  it('Claude Code: uses its own command, and is not offered without it', async () => {
    const home = tmp();
    expect(await state({ home, platform: 'darwin', self, find: () => undefined, env: {} }, 'claude-code')).toMatchObject({ installed: false });
    await expect(setHost('claude-code', true, { home, platform: 'darwin', self, find: () => undefined, env: {} })).rejects.toThrow(/not found/);
    const calls: string[][] = [];
    const run: Runner = async (cmd, args) => { calls.push([cmd, ...args]); return { code: 0, stdout: '', stderr: '' }; };
    await setHost('claude-code', true, { home, platform: 'darwin', self, run, find: () => '/bin/claude', env: {} });
    expect(calls).toEqual([['/bin/claude', 'mcp', 'add', '--transport', 'stdio', '--scope', 'user', HOST_ENTRY, '--', self.command, 'connect']]);
  });
});
