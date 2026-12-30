/**
 * Server-wide options a person can set from the console instead of an
 * environment variable. They live in <home>/.abap-adt-mcp/settings.json and are
 * copied into the process environment at startup (applySettings), so every
 * place that reads an option keeps reading the environment, as before. A
 * variable set from outside always wins over the file. A running server reads
 * the file again when it changes (reloadSettings in src/index.ts).
 */
import fs from 'fs';
import path from 'path';
import { TOOLSETS } from '../toolManifest.js';

export type SettingKey = 'readOnly' | 'audit' | 'identify' | 'disabledToolsets' | 'requestTimeoutSeconds' | 'maxRows' | 'maxCallsPerMinute' | 'exportRoot' | 'browserPath' | 'developer' | 'eclipsePath' | 'autoUpdate';
export type SettingValue = boolean | number | string | string[];
export type SettingSource = 'file' | 'env' | 'default';
export type SettingValues = Partial<Record<SettingKey, SettingValue>>;
export interface SettingState { key: SettingKey; value: SettingValue; source: SettingSource }

export const TIMEOUT_MIN = 10;
export const TIMEOUT_MAX = 3600;
const MAX_PATH = 1024;

/** Toolsets a person may switch off: every one the manifest names, except `core` (always on). */
export const settableToolsets = (): string[] => Object.keys(TOOLSETS).filter((n) => n !== 'core');

interface Def {
  key: SettingKey;
  env: string;
  default: SettingValue;
  /** The value in its stored form, or undefined for "not set"; throws a plain sentence for a value that is not allowed. */
  parse(raw: unknown): SettingValue | undefined;
  /** The environment string the server reads, or undefined for "leave the variable alone". */
  toEnv(value: SettingValue): string | undefined;
  /** The value an environment string stands for. */
  fromEnv(raw: string): SettingValue;
}

const bool = (raw: unknown): boolean => {
  if (typeof raw !== 'boolean') throw new Error('must be true or false');
  return raw;
};
const pathValue = (raw: unknown): string | undefined => {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw !== 'string') throw new Error('must be text');
  const v = raw.trim();
  if (!v) return undefined;
  if (v.length > MAX_PATH || /[\u0000-\u001f]/.test(v)) throw new Error('is not a usable path');
  if (!path.isAbsolute(v) && !path.win32.isAbsolute(v)) throw new Error('must be a full path, starting at the root of a drive or folder tree');
  return v;
};
const LIMIT_MAX = 100000;
/** A whole number from 1 to LIMIT_MAX; empty means "not set". */
const limit = (raw: unknown): number | undefined => {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > LIMIT_MAX) throw new Error(`must be a whole number from 1 to ${LIMIT_MAX}`);
  return n;
};
const names = (raw: string): string[] => raw.split(',').map((s) => s.trim()).filter(Boolean);

const DEFS: Def[] = [
  {
    key: 'readOnly', env: 'MCP_READ_ONLY', default: false,
    parse: (raw) => (raw === undefined || raw === null ? undefined : bool(raw)),
    toEnv: (v) => (v ? 'true' : undefined),
    fromEnv: (raw) => /^(1|true|yes)$/i.test(raw.trim()),
  },
  {
    key: 'audit', env: 'MCP_AUDIT_FILE', default: true,
    parse: (raw) => (raw === undefined || raw === null ? undefined : bool(raw)),
    toEnv: (v) => (v ? undefined : 'off'),
    fromEnv: (raw) => !/^(off|0|false|none)$/i.test(raw.trim()),
  },
  {
    key: 'identify', env: 'MCP_IDENTIFY', default: false,
    parse: (raw) => (raw === undefined || raw === null ? undefined : bool(raw)),
    toEnv: (v) => (v ? 'true' : undefined),
    fromEnv: (raw) => /^(1|true|yes)$/i.test(raw.trim()),
  },
  {
    key: 'disabledToolsets', env: 'MCP_DISABLED_TOOLSETS', default: [],
    parse: (raw) => {
      if (raw === undefined || raw === null) return undefined;
      if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string')) throw new Error('must be a list of toolset names');
      const valid = settableToolsets();
      const bad = raw.filter((x) => !valid.includes(x));
      if (bad.length) throw new Error(`unknown toolset ${bad.map((b) => `"${b}"`).join(', ')}. Valid names: ${valid.join(', ')}`);
      const list = valid.filter((n) => raw.includes(n)); // manifest order, no duplicates
      return list.length ? list : undefined;
    },
    toEnv: (v) => ((v as string[]).length ? (v as string[]).join(',') : undefined),
    fromEnv: (raw) => names(raw).filter((n) => settableToolsets().includes(n)),
  },
  {
    key: 'requestTimeoutSeconds', env: 'SAP_REQUEST_TIMEOUT_SECONDS', default: 600,
    parse: (raw) => {
      if (raw === undefined || raw === null || raw === '') return undefined;
      const n = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
      if (typeof n !== 'number' || !Number.isInteger(n) || n < TIMEOUT_MIN || n > TIMEOUT_MAX) throw new Error(`must be a whole number of seconds from ${TIMEOUT_MIN} to ${TIMEOUT_MAX}`);
      return n;
    },
    toEnv: (v) => String(v),
    fromEnv: (raw) => (raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw) : 600),
  },
  { key: 'maxRows', env: 'MCP_MAX_ROWS', default: 1000, parse: limit, toEnv: (v) => String(v), fromEnv: (raw) => (Number(raw) > 0 ? Number(raw) : 1000) },
  { key: 'maxCallsPerMinute', env: 'MCP_MAX_CALLS_PER_MINUTE', default: 0, parse: limit, toEnv: (v) => String(v), fromEnv: (raw) => (Number(raw) > 0 ? Number(raw) : 0) },
  { key: 'exportRoot', env: 'MCP_EXPORT_ROOT', default: '', parse: pathValue, toEnv: (v) => (v as string) || undefined, fromEnv: (raw) => raw },
  { key: 'browserPath', env: 'SAP_BROWSER_PATH', default: '', parse: pathValue, toEnv: (v) => (v as string) || undefined, fromEnv: (raw) => raw },
  {
    key: 'developer', env: 'MCP_DEVELOPER_MODE', default: false,
    parse: (raw) => (raw === undefined || raw === null ? undefined : bool(raw)),
    toEnv: (v) => (v ? 'true' : undefined),
    fromEnv: (raw) => /^(1|true|yes)$/i.test(raw.trim()),
  },
  { key: 'eclipsePath', env: 'MCP_ECLIPSE_PATH', default: '', parse: pathValue, toEnv: (v) => (v as string) || undefined, fromEnv: (raw) => raw },
  {
    // The installed application downloads new releases by itself and installs them when it is not in use (lib/selfUpdate.ts).
    key: 'autoUpdate', env: 'MCP_AUTO_UPDATE', default: true,
    parse: (raw) => (raw === undefined || raw === null ? undefined : bool(raw)),
    toEnv: (v) => (v ? undefined : 'false'),
    fromEnv: (raw) => !/^(off|0|false|no|none)$/i.test(raw.trim()),
  },
];

export const settingsFile = (home: string) => path.join(home, '.abap-adt-mcp', 'settings.json');

export class SettingsValidationError extends Error {
  constructor(public problems: Partial<Record<SettingKey, string>>) {
    super(Object.entries(problems).map(([k, m]) => `${k}: ${m}`).join('; '));
  }
}

/** Reads the file. Never throws: a file that is not valid JSON, or a value that is not allowed, is left out and reported in `warning`. */
export function readSettings(home: string): { values: SettingValues; warning?: string; file: string } {
  const file = settingsFile(home);
  let text: string;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return { values: {}, file }; }
  let raw: any;
  try { raw = JSON.parse(text); } catch (e: any) { return { values: {}, file, warning: `${file} is not valid JSON and is ignored (${e?.message || e}).` }; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { values: {}, file, warning: `${file} does not hold a JSON object and is ignored.` };
  const values: SettingValues = {};
  const warnings: string[] = [];
  for (const d of DEFS) {
    if (!Object.prototype.hasOwnProperty.call(raw, d.key)) continue;
    try { const v = d.parse(raw[d.key]); if (v !== undefined) (values as any)[d.key] = v; } catch (e: any) { warnings.push(`${d.key} ${e.message}`); }
  }
  return { values, file, ...(warnings.length ? { warning: `${file}: ${warnings.join('; ')}. Those values are ignored.` } : {}) };
}

/** Validates every value given and replaces the file with them (unknown keys are dropped; an empty value clears the setting). Throws SettingsValidationError. */
export function writeSettings(home: string, values: Record<string, unknown>): SettingValues {
  const out: SettingValues = {};
  const problems: Partial<Record<SettingKey, string>> = {};
  for (const d of DEFS) {
    if (!Object.prototype.hasOwnProperty.call(values, d.key)) continue;
    try { const v = d.parse(values[d.key]); if (v !== undefined) (out as any)[d.key] = v; } catch (e: any) { problems[d.key] = e.message; }
  }
  if (Object.keys(problems).length) throw new SettingsValidationError(problems);
  const file = settingsFile(home);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(out, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  return out;
}

const isSet = (v: string | undefined): v is string => v !== undefined && v.trim() !== '';
// Which variables of an environment object applySettings set itself: the only way to tell them from the ones set from outside.
const appliedBy = new WeakMap<object, Set<string>>();
const mine = (env: NodeJS.ProcessEnv) => { let s = appliedBy.get(env); if (!s) appliedBy.set(env, (s = new Set())); return s; };

/**
 * Copies the file's values into `env` for every setting whose variable was not set from outside.
 * Safe to call again (it replaces only what it set before). Returns the keys it applied.
 */
export function applySettings(env: NodeJS.ProcessEnv, home: string, onWarning?: (message: string) => void): SettingKey[] {
  const { values, warning } = readSettings(home);
  if (warning) onWarning?.(warning);
  const own = mine(env);
  const applied: SettingKey[] = [];
  for (const d of DEFS) {
    if (isSet(env[d.env]) && !own.has(d.env)) continue; // set from outside: it wins
    const v = d.key in values ? d.toEnv(values[d.key]!) : undefined;
    if (v === undefined) { if (own.delete(d.env)) delete env[d.env]; continue; }
    env[d.env] = v;
    own.add(d.env);
    applied.push(d.key);
  }
  return applied;
}

/** A copy of `env` without what applySettings put there, for a program that takes over from this one: it reads the file itself, and would take those values for ones fixed from outside. */
export function outsideEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out = { ...env };
  for (const name of mine(env)) delete out[name];
  return out;
}

/** Every setting with its value and where it comes from: a variable set from outside ('env', fixed), the file, or the default. */
export function settingsState(env: NodeJS.ProcessEnv, home: string): SettingState[] {
  const { values } = readSettings(home);
  const own = mine(env);
  return DEFS.map((d) => {
    const raw = env[d.env];
    if (isSet(raw) && !own.has(d.env)) return { key: d.key, value: d.fromEnv(raw), source: 'env' as const };
    if (d.key in values) return { key: d.key, value: values[d.key]!, source: 'file' as const };
    return { key: d.key, value: d.default, source: 'default' as const };
  });
}
