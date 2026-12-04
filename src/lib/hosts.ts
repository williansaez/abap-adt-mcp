/**
 * Connecting the tools (hosts) to the application's MCP server from the Settings screen, so nobody
 * edits a configuration file by hand. A connected host starts `abap-adt-mcp connect` (lib/bridge.ts).
 *
 * - Claude Desktop: the `mcpServers` object of claude_desktop_config.json.
 * - Claude Code: its own command, `claude mcp add --scope user` (its file is rewritten by Claude Code
 *   itself, so it is only read here), plus the skill that teaches the agent how to use the tools, as a
 *   personal skill in ~/.claude/skills.
 * - Codex: a `[mcp_servers.<name>]` table in ~/.codex/config.toml, plus the same skill in ~/.agents/skills,
 *   the personal skills folder Codex reads.
 *
 * An entry that was there before (the npx registration of 2.x) is kept aside and put back when the
 * host is disconnected, and the host's file gets a .bak copy before its first change.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Runner, defaultRun } from './shortcuts.js';

export const HOST_ENTRY = 'abap-adt-mcp';
export type HostId = 'claude-desktop' | 'claude-code' | 'codex';
export interface HostState {
  id: HostId; name: string; installed: boolean; connected: boolean;
  /** registered another way (an older setup) */ other: boolean;
  /** `other`, and it is this application at a place it no longer runs from (a disk image, another folder) */ moved?: boolean;
  /** the file the connection changes */ target: string;
  /** the folder of the skill that comes with the connection, when there is one */ skill?: string;
}
export interface HostCommand { command: string; args: string[] }
export interface HostOpts { home?: string; platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv; run?: Runner; self?: HostCommand; find?: (candidates: string[]) => string | undefined; skill?: () => string }

const NAMES: Record<HostId, string> = { 'claude-desktop': 'Claude Desktop', 'claude-code': 'Claude Code', codex: 'Codex' };
export const HOST_IDS = Object.keys(NAMES) as HostId[];

/** What a host has to start: this program in bridge mode. */
export function selfCommand(): HostCommand {
  return (globalThis as any).__ABAP_ADT_MCP_BUNDLED__ === true
    ? { command: process.execPath, args: ['connect'] }
    : { command: process.execPath, args: [process.argv[1], 'connect'] };
}

/** The skill text: an asset of the standalone executable, a file of the npm package. */
const defaultSkill = (): string =>
  (globalThis as any).__ABAP_ADT_MCP_BUNDLED__ === true
    ? Buffer.from(require('node:sea').getAsset('SKILL.md')).toString('utf8')
    : fs.readFileSync(path.join(__dirname, '..', '..', 'skills', HOST_ENTRY, 'SKILL.md'), 'utf8');

const ctx = (o: HostOpts) => ({
  home: o.home ?? os.homedir(), platform: o.platform ?? process.platform, env: o.env ?? process.env,
  run: o.run ?? defaultRun, self: o.self ?? selfCommand(), find: o.find ?? ((c: string[]) => c.find((p) => fs.existsSync(p))), skill: o.skill ?? defaultSkill,
});
type Ctx = ReturnType<typeof ctx>;

// Claude Desktop from the Microsoft Store keeps its configuration in a folder of its own package
// (Local\Claude-Data\claude_<publisher id>), not in Roaming\Claude where the one from the website does.
function storeDesktopDir(c: Ctx): string | undefined {
  const root = path.join(c.env.LOCALAPPDATA || path.join(c.home, 'AppData', 'Local'), 'Claude-Data');
  try {
    const dir = fs.readdirSync(root, { withFileTypes: true }).find((d) => d.isDirectory() && /^claude_/i.test(d.name));
    return dir && path.join(root, dir.name);
  } catch { return undefined; }
}
const desktopFile = (c: Ctx) => c.platform === 'win32'
  ? path.join(storeDesktopDir(c) ?? path.join(c.env.APPDATA || path.join(c.home, 'AppData', 'Roaming'), 'Claude'), 'claude_desktop_config.json')
  : c.platform === 'darwin' ? path.join(c.home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
    : path.join(c.home, '.config', 'Claude', 'claude_desktop_config.json');
const codexFile = (c: Ctx) => path.join(c.home, '.codex', 'config.toml');
// Where Claude Code keeps the servers of the user, by its own rule: the older file inside its folder when
// that one has content, else .claude.json in the home folder (or in CLAUDE_CONFIG_DIR).
const claudeCodeFile = (c: Ctx) => {
  const legacy = path.join(c.env.CLAUDE_CONFIG_DIR || path.join(c.home, '.claude'), '.config.json');
  try { if (fs.statSync(legacy).size > 0) return legacy; } catch { /* the usual case: there is none */ }
  return path.join(c.env.CLAUDE_CONFIG_DIR || c.home, '.claude.json');
};
const keptFile = (c: Ctx) => path.join(c.home, '.abap-adt-mcp', 'hosts-previous.json');

/** The `claude` command: a GUI application does not inherit the PATH of the user's shell. */
function claudeCli(c: Ctx): string | undefined {
  const names = c.platform === 'win32' ? ['claude.cmd', 'claude.exe'] : ['claude'];
  const dirs = [
    ...(c.env.PATH || '').split(path.delimiter).filter(Boolean),
    path.join(c.home, '.local', 'bin'), path.join(c.home, '.claude', 'local'), '/opt/homebrew/bin', '/usr/local/bin',
    path.join(c.env.APPDATA || '', 'npm'),
  ];
  return c.find(dirs.flatMap((d) => names.map((n) => path.join(d, n))));
}

// The skill that comes with a connection, as a personal skill of the tool. A marker file says this application
// wrote it: a skill of the same name the user made is never overwritten or removed.
/** Claude Code reads personal skills from its own folder, which CLAUDE_CONFIG_DIR moves along with its settings. */
export const claudeSkillDir = (home: string, env: NodeJS.ProcessEnv = {}) => path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'skills', HOST_ENTRY);
export const codexSkillDir = (home: string) => path.join(home, '.agents', 'skills', HOST_ENTRY);
const SKILL_MARK = '.written-by-abap-adt-mcp';
function writeSkill(dir: string, c: Ctx): void {
  try {
    if (fs.existsSync(dir) && !fs.existsSync(path.join(dir, SKILL_MARK))) return;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), c.skill());
    fs.writeFileSync(path.join(dir, SKILL_MARK), '');
  } catch { /* the connection works without the skill */ }
}
function removeSkill(dir: string): void {
  try { if (fs.existsSync(path.join(dir, SKILL_MARK))) fs.rmSync(dir, { recursive: true, force: true }); } catch { /* nothing to undo */ }
}

const isOurs = (e: any, c: Ctx) => !!e && e.command === c.self.command && JSON.stringify(e.args || []) === JSON.stringify(c.self.args);
// Our own entry written by a copy of this application that ran from another place: nothing worth keeping.
const isMoved = (e: any, c: Ctx) => !!e && !isOurs(e, c) && JSON.stringify(e.args || []) === JSON.stringify(c.self.args);
const readJson = (file: string): any => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return undefined; } };

function writeWithBackup(file: string, text: string): void {
  if (fs.existsSync(file) && !fs.existsSync(file + '.bak')) fs.copyFileSync(file, file + '.bak');
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function keep(c: Ctx, id: HostId, entry: unknown | undefined): unknown {
  const all = readJson(keptFile(c)) || {};
  const before = all[id];
  if (entry === undefined) delete all[id]; else all[id] = entry;
  fs.mkdirSync(path.dirname(keptFile(c)), { recursive: true, mode: 0o700 });
  fs.writeFileSync(keptFile(c), JSON.stringify(all, null, 2), { mode: 0o600 });
  return before;
}

// ---- Codex: one table of a TOML file, edited as text so the rest of the file stays as the user wrote it ----

const tomlString = (s: string) => (s.includes("'") ? JSON.stringify(s) : `'${s}'`);
const codexHeader = /^\s*\[mcp_servers\.(?:"abap-adt-mcp"|abap-adt-mcp)(?:\.[^\]]+)?\]\s*$/;

/** The lines of our table (and its sub-tables), as [start, end) ranges. */
function codexRanges(lines: string[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < lines.length; i++) {
    if (!codexHeader.test(lines[i])) continue;
    let end = i + 1;
    while (end < lines.length && !/^\s*\[/.test(lines[end])) end++;
    out.push([i, end]);
    i = end - 1;
  }
  return out;
}
export function codexWithout(text: string): { text: string; removed: string } {
  const lines = text.split('\n');
  const ranges = codexRanges(lines);
  const removed = ranges.map(([a, b]) => lines.slice(a, b).join('\n')).join('\n');
  for (const [a, b] of ranges.reverse()) lines.splice(a, b - a);
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n'), removed };
}
export function codexWith(text: string, self: HostCommand): string {
  const base = codexWithout(text).text.replace(/\s*$/, '');
  const block = `[mcp_servers.${HOST_ENTRY}]\ncommand = ${tomlString(self.command)}\nargs = [${self.args.map(tomlString).join(', ')}]\n`;
  return (base ? base + '\n\n' : '') + block;
}

// ---- state and change ----

async function stateOf(id: HostId, c: Ctx): Promise<HostState> {
  const base = { id, name: NAMES[id] };
  if (id === 'claude-desktop') {
    const file = desktopFile(c);
    const e = (readJson(file)?.mcpServers || {})[HOST_ENTRY];
    return { ...base, installed: fs.existsSync(path.dirname(file)), connected: isOurs(e, c), other: !!e && !isOurs(e, c), moved: isMoved(e, c), target: file };
  }
  if (id === 'claude-code') {
    const e = (readJson(claudeCodeFile(c))?.mcpServers || {})[HOST_ENTRY];
    return { ...base, installed: !!claudeCli(c), connected: isOurs(e, c), other: !!e && !isOurs(e, c), moved: isMoved(e, c), target: claudeCodeFile(c), skill: claudeSkillDir(c.home, c.env) };
  }
  let text = '';
  try { text = fs.readFileSync(codexFile(c), 'utf8'); } catch { /* no file yet */ }
  const mine = codexWithout(text).removed;
  const ours = mine.includes(`command = ${tomlString(c.self.command)}`) && mine.includes(tomlString('connect'));
  return { ...base, installed: fs.existsSync(path.dirname(codexFile(c))), connected: ours, other: !!mine && !ours, moved: !!mine && !ours && mine.includes(`args = [${c.self.args.map(tomlString).join(', ')}]`), target: codexFile(c), skill: codexSkillDir(c.home) };
}

export async function hostStates(opts: HostOpts = {}): Promise<HostState[]> {
  const c = ctx(opts);
  return Promise.all(HOST_IDS.map((id) => stateOf(id, c)));
}

export async function setHost(id: HostId, on: boolean, opts: HostOpts = {}): Promise<HostState> {
  const c = ctx(opts);
  if (!HOST_IDS.includes(id)) throw new Error(`Unknown tool: ${id}`);
  const now = await stateOf(id, c);
  if (!now.installed) throw new Error(`${NAMES[id]} was not found on this computer.`);

  if (id === 'claude-desktop') {
    const file = desktopFile(c);
    const json = readJson(file) ?? (fs.existsSync(file) ? undefined : {});
    if (json === undefined || typeof json !== 'object') throw new Error(`${file} is not valid JSON; it was left as it is.`);
    json.mcpServers = json.mcpServers && typeof json.mcpServers === 'object' ? json.mcpServers : {};
    const current = json.mcpServers[HOST_ENTRY];
    if (on) {
      if (current && !isOurs(current, c) && !isMoved(current, c)) keep(c, id, current);
      json.mcpServers[HOST_ENTRY] = { command: c.self.command, args: c.self.args };
    } else if (isOurs(current, c)) {
      const before = keep(c, id, undefined);
      if (before) json.mcpServers[HOST_ENTRY] = before; else delete json.mcpServers[HOST_ENTRY];
    }
    writeWithBackup(file, JSON.stringify(json, null, 2) + '\n');
  } else if (id === 'claude-code') {
    const cli = claudeCli(c)!;
    // Disconnecting leaves a registration that is not ours where it is.
    if (now.connected || (on && now.other)) {
      const r = await c.run(cli, ['mcp', 'remove', '--scope', 'user', HOST_ENTRY]);
      if (r.code !== 0) throw new Error(`Claude Code refused the change: ${r.stderr.trim() || r.stdout.trim()}`);
    }
    if (on) {
      const add = () => c.run(cli, ['mcp', 'add', '--transport', 'stdio', '--scope', 'user', HOST_ENTRY, '--', c.self.command, ...c.self.args]);
      let r = await add();
      // Claude Code knows an entry this application did not see in its file: it is replaced, as the user asked.
      if (r.code !== 0 && /already exists/i.test(r.stderr + r.stdout)) {
        await c.run(cli, ['mcp', 'remove', '--scope', 'user', HOST_ENTRY]);
        r = await add();
      }
      if (r.code !== 0) throw new Error(`Claude Code refused the change: ${r.stderr.trim() || r.stdout.trim()}`);
      writeSkill(claudeSkillDir(c.home, c.env), c);
      // A copy an earlier version left in the usual folder, where this Claude Code does not look.
      if (claudeSkillDir(c.home) !== claudeSkillDir(c.home, c.env)) removeSkill(claudeSkillDir(c.home));
    } else {
      removeSkill(claudeSkillDir(c.home, c.env));
      removeSkill(claudeSkillDir(c.home));
    }
  } else {
    const file = codexFile(c);
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch { /* created below */ }
    const { text: without, removed } = codexWithout(text);
    if (on) {
      if (now.other && !now.moved) keep(c, id, removed);
      writeWithBackup(file, codexWith(text, c.self));
      writeSkill(codexSkillDir(c.home), c);
    } else if (now.connected) {
      const before = keep(c, id, undefined);
      writeWithBackup(file, typeof before === 'string' && before ? without.replace(/\s*$/, '') + '\n\n' + before + '\n' : without);
      removeSkill(codexSkillDir(c.home));
    }
  }
  return stateOf(id, c);
}
