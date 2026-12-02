import fs from 'fs';
import os from 'os';
import path from 'path';
import { hostStates, setHost, codexWith, codexWithout, claudeSkillDir, codexSkillDir, HOST_ENTRY } from '../hosts';
import { Runner } from '../shortcuts';

const self = { command: '/Apps/ABAP ADT MCP.app/Contents/Resources/abap-adt-mcp', args: ['connect'] };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'adthosts-'));
const state = async (o: any, id: string) => (await hostStates(o)).find((h) => h.id === id)!;

describe('connected tools', () => {
  it('Claude Desktop: an entry of this application at another place is replaced, not kept', async () => {
    const home = tmp();
    const file = path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ mcpServers: { [HOST_ENTRY]: { command: '/Volumes/Old/abap-adt-mcp', args: ['connect'] } } }));
    const o = { home, platform: 'darwin' as const, self, find: () => undefined };
    expect(await state(o, 'claude-desktop')).toMatchObject({ connected: false, other: true, moved: true });
    expect(await setHost('claude-desktop', true, o)).toMatchObject({ connected: true, other: false, moved: false });
    expect(await setHost('claude-desktop', false, o)).toMatchObject({ connected: false, other: false });
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).mcpServers[HOST_ENTRY]).toBeUndefined();
  });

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
    const o = { home, platform: 'darwin' as const, self, find: () => undefined, skill: () => '# the skill' };
    expect(await setHost('codex', true, o)).toMatchObject({ connected: true, skill: codexSkillDir(home) });
    expect(fs.readFileSync(path.join(codexSkillDir(home), 'SKILL.md'), 'utf8')).toBe('# the skill'); // the folder Codex reads personal skills from
    expect(await setHost('codex', false, o)).toMatchObject({ connected: false, other: false });
    expect(fs.existsSync(codexSkillDir(home))).toBe(false);
    expect(fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8').trim()).toBe(before.trim());
  });

  it('Claude Desktop on Windows: the Microsoft Store folder is used when it is there, else Roaming', async () => {
    const home = tmp();
    const env = { APPDATA: path.join(home, 'Roaming'), LOCALAPPDATA: path.join(home, 'Local') };
    const o = { home, platform: 'win32' as const, self, find: () => undefined, env };
    expect(await state(o, 'claude-desktop')).toMatchObject({ installed: false, target: path.join(home, 'Roaming', 'Claude', 'claude_desktop_config.json') });
    fs.mkdirSync(path.join(home, 'Roaming', 'Claude'), { recursive: true });
    expect(await state(o, 'claude-desktop')).toMatchObject({ installed: true });
    const store = path.join(home, 'Local', 'Claude-Data', 'claude_pzs8sxrjxfjjc');
    fs.mkdirSync(store, { recursive: true });
    fs.writeFileSync(path.join(store, 'claude_desktop_config.json'), JSON.stringify({ preferences: { a: 1 } }));
    expect(await state(o, 'claude-desktop')).toMatchObject({ installed: true, connected: false, target: path.join(store, 'claude_desktop_config.json') });
    expect(await setHost('claude-desktop', true, o)).toMatchObject({ connected: true });
    const json = JSON.parse(fs.readFileSync(path.join(store, 'claude_desktop_config.json'), 'utf8'));
    expect(json.preferences).toEqual({ a: 1 });
    expect(json.mcpServers[HOST_ENTRY]).toEqual({ command: self.command, args: ['connect'] });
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

  it('Claude Code: reads the file Claude Code itself uses, and replaces an entry it did not see', async () => {
    const home = tmp();
    const entry = { mcpServers: { [HOST_ENTRY]: { command: self.command, args: self.args } } };
    const o = { home, platform: 'win32' as const, self, find: () => 'C:/claude.exe', env: {} };
    // The older file inside .claude wins when it has content.
    fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(home, '.claude', '.config.json'), JSON.stringify(entry));
    expect(await state(o, 'claude-code')).toMatchObject({ connected: true, target: path.join(home, '.claude', '.config.json') });
    fs.writeFileSync(path.join(home, '.claude', '.config.json'), '');
    expect(await state(o, 'claude-code')).toMatchObject({ connected: false, target: path.join(home, '.claude.json') });
    // CLAUDE_CONFIG_DIR moves the file.
    const dir = path.join(home, 'cfg');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, '.claude.json'), JSON.stringify(entry));
    expect(await state({ ...o, env: { CLAUDE_CONFIG_DIR: dir } }, 'claude-code')).toMatchObject({ connected: true });

    const calls: string[] = [];
    let adds = 0;
    const run: Runner = async (_cmd, args) => {
      calls.push(args[1]);
      if (args[1] === 'add' && adds++ === 0) return { code: 1, stdout: '', stderr: 'MCP server abap-adt-mcp already exists in user config' };
      return { code: 0, stdout: '', stderr: '' };
    };
    await setHost('claude-code', true, { ...o, run });
    expect(calls).toEqual(['add', 'remove', 'add']);
    await expect(setHost('claude-code', true, { ...o, run: async () => ({ code: 1, stdout: '', stderr: 'no permission' }) })).rejects.toThrow(/no permission/);
  });

  it('Claude Code: the skill comes with the connection and leaves with it, and a skill the user made is left alone', async () => {
    const home = tmp();
    const run: Runner = async () => ({ code: 0, stdout: '', stderr: '' });
    const o = { home, platform: 'darwin' as const, self, run, find: () => '/bin/claude', env: {}, skill: () => '# the skill' };
    const dir = claudeSkillDir(home);
    await setHost('claude-code', true, o);
    expect(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8')).toBe('# the skill');
    // Disconnecting asks Claude Code to remove the entry; the state file is read to know it was connected.
    fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { [HOST_ENTRY]: { command: self.command, args: self.args } } }));
    await setHost('claude-code', false, o);
    expect(fs.existsSync(dir)).toBe(false);

    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), '# mine');
    await setHost('claude-code', true, o);
    expect(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8')).toBe('# mine');
    await setHost('claude-code', false, o);
    expect(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8')).toBe('# mine');
  });

  it('Claude Code: with CLAUDE_CONFIG_DIR the skill goes to the folder Claude Code reads, and the copy in the usual folder leaves', async () => {
    const home = tmp();
    const cfg = path.join(home, 'AppData', 'App_Claude');
    const run: Runner = async () => ({ code: 0, stdout: '', stderr: '' });
    const o = { home, platform: 'win32' as const, self, run, find: () => 'claude.cmd', env: { CLAUDE_CONFIG_DIR: cfg }, skill: () => '# the skill' };
    await setHost('claude-code', true, { ...o, env: {} }); // what a version without this rule left behind
    expect(fs.existsSync(claudeSkillDir(home))).toBe(true);
    await setHost('claude-code', true, o);
    expect(claudeSkillDir(home, o.env)).toBe(path.join(cfg, 'skills', HOST_ENTRY));
    expect(fs.readFileSync(path.join(cfg, 'skills', HOST_ENTRY, 'SKILL.md'), 'utf8')).toBe('# the skill');
    expect(fs.existsSync(claudeSkillDir(home))).toBe(false);
    expect((await hostStates(o)).find((h) => h.id === 'claude-code')!.skill).toBe(path.join(cfg, 'skills', HOST_ENTRY));
  });
});
