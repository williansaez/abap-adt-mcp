/**
 * The system's own secret store, for passwords and tokens that must not sit as text in systems.json:
 * the macOS Keychain, Windows DPAPI (per user), and libsecret (`secret-tool`) on Linux.
 * The file keeps only a reference, `${keychain:NAME}`. Values travel through stdin, never through a
 * command line, and a failing call never puts the value in its message.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync, SpawnSyncReturns } from 'child_process';

export const KEYCHAIN_SERVICE = 'abap-adt-mcp';
/** Names are letters, digits and . _ - / : a system name, a dot and a field. */
export const KEYCHAIN_NAME_RE = /^[A-Za-z0-9._/-]{1,120}$/;
export const KEYCHAIN_REF_RE = /^\$\{keychain:([A-Za-z0-9._/-]{1,120})\}$/;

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
  return {
    label: 'Keychain',
    set(name, value) {
      checkName(name);
      // `security -i` reads its commands from stdin, so the value never shows in a process list. The encoded value has no characters that need quoting.
      const r = run('security', ['-i'], `add-generic-password -U -s ${KEYCHAIN_SERVICE} -a ${name} -w ${encode(value)}\n`);
      if (!ok(r)) fail('could not write to the Keychain', r);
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
}

const PS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command'];
const PS_ENCRYPT = "[Console]::InputEncoding=[Text.Encoding]::UTF8; $v=[Console]::In.ReadToEnd(); ConvertTo-SecureString $v -AsPlainText -Force | ConvertFrom-SecureString";
const PS_DECRYPT = "[Console]::InputEncoding=[Text.Encoding]::UTF8; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); $b=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try { [Console]::Out.Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }";

/** DPAPI through PowerShell: only this Windows user can decrypt the files, which hold nothing readable. */
function windowsStore(run: Run, dir: string): SecretStore {
  const file = (name: string) => path.join(dir, encodeURIComponent(name) + '.dpapi');
  return {
    label: 'Windows protected storage',
    set(name, value) {
      checkName(name);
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
      return String(r.stdout);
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
