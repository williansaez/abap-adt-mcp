/**
 * The system's own secret store, for passwords and tokens that must not sit as text in systems.json:
 * the macOS Keychain, Windows DPAPI (per user), and libsecret (`secret-tool`) on Linux.
 * The file keeps only a reference, `${keychain:NAME}`. Values travel through stdin, never through a
 * command line, and a failing call never puts the value in its message.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawnSync, SpawnSyncReturns } from 'child_process';

export const KEYCHAIN_SERVICE = 'abap-adt-mcp';
/** Names start with a letter or digit (never an option for a tool) and use letters, digits and . _ - / only. */
export const KEYCHAIN_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,119}$/;
export const KEYCHAIN_REF_RE = /^\$\{keychain:([A-Za-z0-9][A-Za-z0-9._/-]{0,119})\}$/;
/** The fields of an entry that may hold a secret, as a dotted path. */
export const SECRET_KEYS = ['password', 'gitPassword', 'oauth.clientSecret', 'tls.passphrase'];
/** `security -i` reads one line of at most about 4 KB, and the value goes in as hex. */
export const MAX_SECRET_BYTES = 1500;

const originOf = (u: unknown) => { try { return new URL(String(u)).origin; } catch { return String(u ?? '').trim().toLowerCase(); } };
/** The address a value is tied to; gitPassword and tls.passphrase are not tied to an entry address. */
const addressFor = (field: string, entry: any): unknown =>
  field === 'password' ? entry?.url : field === 'oauth.clientSecret' ? entry?.oauth?.tokenUrl : undefined;
const hasAddress = (field: string) => field === 'password' || field === 'oauth.clientSecret';

/**
 * A secret is stored under SYSTEM.FIELD.RANDOM[.BINDING]. The random part is new for every write, so saving never
 * overwrites the item a file still points at. BINDING is a hash of the address the secret is sent to: a file that is
 * edited to send it somewhere else no longer matches, and the server refuses to read it out.
 */
export function bindingOf(field: string, entry: any): string | undefined {
  if (!hasAddress(field)) return undefined;
  // The text is the public origin of an address (a URL), not a secret. A key derivation function is used
  // only because the entry also holds secrets and a plain hash of anything near them reads as a password hash.
  const origin = originOf(addressFor(field, entry));
  return crypto.pbkdf2Sync(origin, 'abap-adt-mcp secret binding', 1000, 4, 'sha256').toString('hex');
}
export function newSecretName(system: string, field: string, entry: any): string {
  const binding = bindingOf(field, entry);
  return `${system}.${field}.${crypto.randomBytes(5).toString('hex')}${binding ? '.' + binding : ''}`;
}
/** Does this stored name belong to this entry and field, and to its current address? */
export function secretNameFits(name: string, system: string, field: string, entry: any): boolean {
  const binding = bindingOf(field, entry);
  return name.startsWith(`${system}.${field}.`) && (binding === undefined || name.endsWith('.' + binding));
}

export interface SecretStore {
  /** What the user calls it: "Keychain", "Windows credential store", "Secret Service". */
  label: string;
  set(name: string, value: string): void;
  /** undefined when the name is not stored; throws when the store itself fails. */
  get(name: string): string | undefined;
  remove(name: string): void;
}

export type Run = (cmd: string, args: string[], input?: string) => Pick<SpawnSyncReturns<string>, 'status' | 'stdout' | 'stderr' | 'error'>;
const defaultRun: Run = (cmd, args, input) => spawnSync(cmd, args, { input, encoding: 'utf8', windowsHide: true, timeout: 20_000, maxBuffer: 1 << 20 });

const ok = (r: ReturnType<Run>) => !r.error && r.status === 0;
const fail = (what: string, r: ReturnType<Run>): never => {
  // The stderr of these tools names the item, never the value, but keep it short.
  throw new Error(`${what}${r.error ? `: ${r.error.message}` : r.stderr ? `: ${String(r.stderr).trim().slice(0, 200)}` : ''}`);
};
const checkName = (name: string) => { if (!KEYCHAIN_NAME_RE.test(name)) throw new Error(`invalid secret name "${name}"`); };
/** `security -w` answers in hexadecimal for data that is not plain ASCII, so a value is always stored as u8:<hex> and decoded here. */
const encode = (s: string) => 'u8:' + Buffer.from(s, 'utf8').toString('hex');
const decode = (s: string) => (/^u8:([0-9a-f]*)$/.test(s) ? Buffer.from(s.slice(3), 'hex').toString('utf8') : s);

function macStore(run: Run): SecretStore {
  const store: SecretStore = {
    label: 'Keychain',
    set(name, value) {
      checkName(name);
      if (Buffer.byteLength(value) > MAX_SECRET_BYTES) throw new Error(`a secret can be at most ${MAX_SECRET_BYTES} bytes`);
      // `security -i` reads its commands from stdin, so the value never shows in a process list. The encoded value has no characters that need quoting.
      const r = run('security', ['-i'], `add-generic-password -U -s ${KEYCHAIN_SERVICE} -a ${name} -w ${encode(value)}\n`);
      if (!ok(r)) fail('could not write to the Keychain', r);
      // Read it back: a locked or refusing Keychain must not look like success.
      if (store.get(name) !== value) throw new Error('the Keychain did not keep the secret');
    },
    get(name) {
      checkName(name);
      const r = run('security', ['find-generic-password', '-s', KEYCHAIN_SERVICE, '-a', name, '-w']);
      if (r.status === 44) return undefined; // errSecItemNotFound
      if (!ok(r)) fail('could not read the Keychain', r);
      return decode(String(r.stdout).replace(/\r?\n$/, ''));
    },
    remove(name) {
      checkName(name);
      const r = run('security', ['delete-generic-password', '-s', KEYCHAIN_SERVICE, '-a', name]);
      if (!ok(r) && r.status !== 44) fail('could not remove from the Keychain', r);
    },
  };
  return store;
}

const PS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command'];
const PS_ENCRYPT = "[Console]::InputEncoding=[Text.Encoding]::UTF8; $v=[Console]::In.ReadToEnd(); ConvertTo-SecureString $v -AsPlainText -Force | ConvertFrom-SecureString";
const PS_DECRYPT = "[Console]::InputEncoding=[Text.Encoding]::UTF8; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); $b=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try { [Console]::Out.Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }";

/** DPAPI through PowerShell: only this Windows user can decrypt the files, which hold nothing readable. */
function windowsStore(run: Run, dir: string): SecretStore {
  // Windows file names ignore case, and CON, NUL and friends are devices: a fixed prefix and lower case rule both out.
  const file = (name: string) => path.join(dir, 's-' + encodeURIComponent(name).toLowerCase() + '.dpapi');
  return {
    label: 'Windows protected storage',
    set(name, value) {
      checkName(name);
      if (Buffer.byteLength(value) > MAX_SECRET_BYTES) throw new Error(`a secret can be at most ${MAX_SECRET_BYTES} bytes`);
      const r = run('powershell.exe', [...PS, PS_ENCRYPT], value);
      if (!ok(r) || !String(r.stdout).trim()) return fail('could not encrypt the secret', r);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(file(name), String(r.stdout).trim() + '\n', { mode: 0o600 });
    },
    get(name) {
      checkName(name);
      let blob: string;
      try { blob = fs.readFileSync(file(name), 'utf8'); } catch (e: any) { if (e.code === 'ENOENT') return undefined; throw e; }
      const r = run('powershell.exe', [...PS, PS_DECRYPT], blob);
      if (!ok(r)) fail('could not decrypt the secret (stored by another Windows user?)', r);
      return String(r.stdout).replace(/^\uFEFF/, '');
    },
    remove(name) {
      checkName(name);
      fs.rmSync(file(name), { force: true });
    },
  };
}

function linuxStore(run: Run): SecretStore | undefined {
  if (!ok(run('secret-tool', ['--version']))) return undefined;
  return {
    label: 'Secret Service',
    set(name, value) {
      checkName(name);
      if (Buffer.byteLength(value) > MAX_SECRET_BYTES) throw new Error(`a secret can be at most ${MAX_SECRET_BYTES} bytes`);
      const r = run('secret-tool', ['store', '--label', `abap-adt-mcp ${name}`, 'service', KEYCHAIN_SERVICE, 'account', name], value);
      if (!ok(r)) fail('could not write to the Secret Service', r);
    },
    get(name) {
      checkName(name);
      const r = run('secret-tool', ['lookup', 'service', KEYCHAIN_SERVICE, 'account', name]);
      if (r.status === 1 && !String(r.stderr).trim()) return undefined; // not found
      if (!ok(r)) fail('could not read the Secret Service', r);
      return String(r.stdout);
    },
    remove(name) {
      checkName(name);
      run('secret-tool', ['clear', 'service', KEYCHAIN_SERVICE, 'account', name]);
    },
  };
}

/** The store of this machine, or undefined where there is none (a Linux without libsecret). */
export function secretStore(platform: NodeJS.Platform = process.platform, run: Run = defaultRun, home = os.homedir()): SecretStore | undefined {
  if (platform === 'darwin') return macStore(run);
  if (platform === 'win32') return windowsStore(run, path.join(home, '.abap-adt-mcp', 'secrets'));
  if (platform === 'linux') return linuxStore(run);
  return undefined;
}
