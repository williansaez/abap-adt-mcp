import fs from 'fs';
import os from 'os';
import path from 'path';
import { secretStore, newSecretName, Run } from '../secretStore';
import { resolveEnvRefs, validateSystemsObject } from '../systems';

type Call = { cmd: string; args: string[]; input?: string };
const fakeRun = (answer: (c: Call) => { status: number; stdout?: string; stderr?: string }): { run: Run; calls: Call[] } => {
  const calls: Call[] = [];
  return { calls, run: (cmd, args, input) => { const c = { cmd, args, input }; calls.push(c); const a = answer(c); return { status: a.status, stdout: a.stdout ?? '', stderr: a.stderr ?? '', error: undefined }; } };
};
const SECRET = 'Tr1cky $ecret! çã "q"';

describe('secret store backends', () => {
  it('macOS: the value goes through stdin, encoded, never through the arguments', () => {
    let stored = '';
    const { run, calls } = fakeRun((c) => {
      if (c.args[0] === '-i') { stored = c.input!.match(/-w (\S+)/)![1]; return { status: 0 }; }
      return { status: 0, stdout: stored + '\n' };
    });
    secretStore('darwin', run)!.set('ECC.password', SECRET);
    expect(calls[0].cmd).toBe('security');
    expect(calls[0].args).toEqual(['-i']);
    expect(calls[0].input).toMatch(/^add-generic-password -U -s abap-adt-mcp -a ECC\.password -w u8:[0-9a-f]+\n$/);
    expect(JSON.stringify(calls)).not.toContain('Tr1cky');
  });

  it('macOS: reads decode what was written, a missing item is undefined', () => {
    let stored = '';
    const { run } = fakeRun((c) => {
      if (c.cmd === 'security' && c.args[0] === '-i') { stored = c.input!.match(/-w (\S+)/)![1]; return { status: 0 }; }
      return stored ? { status: 0, stdout: stored + '\n' } : { status: 44 };
    });
    const s = secretStore('darwin', run)!;
    expect(s.get('A.b')).toBeUndefined();
    s.set('A.b', SECRET);
    expect(s.get('A.b')).toBe(SECRET);
  });

  it('refuses names that could carry an option or a second command', () => {
    const s = secretStore('darwin', fakeRun(() => ({ status: 0 })).run)!;
    for (const bad of ['a b', '-w x', '--version', '-x.y', 'a;b', 'a\nb', '', '$(x)']) expect(() => s.set(bad, 'v')).toThrow(/invalid secret name/);
  });

  it('refuses a secret too long for the Keychain line, and one the Keychain did not keep', () => {
    const s = secretStore('darwin', fakeRun(() => ({ status: 0 })).run)!;
    expect(() => s.set('a.b', 'x'.repeat(1501))).toThrow(/at most 1500 bytes/);
    // status 0 from `security -i` but nothing stored (a locked Keychain): the read-back catches it
    expect(() => s.set('a.b', 'v')).toThrow(/did not keep the secret/);
  });

  it('Windows: DPAPI through PowerShell with stdin, one file per secret, nothing readable on disk', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'adt-secrets-'));
    const { run, calls } = fakeRun((c) => c.args.join(' ').includes('ConvertFrom-SecureString') ? { status: 0, stdout: 'ENCRYPTEDBLOB\n' } : { status: 0, stdout: SECRET });
    const s = secretStore('win32', run, home)!;
    s.set('ECC.password', SECRET);
    const file = path.join(home, '.abap-adt-mcp', 'secrets', 's-ecc.password.dpapi');
    expect(fs.readFileSync(file, 'utf8').trim()).toBe('ENCRYPTEDBLOB');
    expect(calls[0].input).toBe(SECRET);
    expect(JSON.stringify(calls.map((c) => c.args))).not.toContain('Tr1cky');
    expect(s.get('ECC.password')).toBe(SECRET);
    expect(s.get('missing.one')).toBeUndefined();
    s.remove('ECC.password');
    expect(fs.existsSync(file)).toBe(false);
  });

  it('Linux: none without secret-tool, stdin with it', () => {
    expect(secretStore('linux', fakeRun(() => ({ status: 127 })).run)).toBeUndefined();
    const { run, calls } = fakeRun(() => ({ status: 0 }));
    secretStore('linux', run)!.set('A.b', SECRET);
    expect(calls[1].cmd).toBe('secret-tool');
    expect(calls[1].input).toBe(SECRET);
    expect(JSON.stringify(calls.map((c) => c.args))).not.toContain('Tr1cky');
  });
});

describe('${keychain:NAME} in the systems file', () => {
  const ECC = { url: 'https://ecc.example:44300', authType: 'basic', user: 'U' };
  const name = (field: string, entry: any, system = 'ECC') => newSecretName(system, field, entry);
  const reader = (items: Record<string, string>) => (n: string) => items[n];

  it('resolves in secret fields only, and only as the whole value', () => {
    const n = name('password', ECC);
    const read = reader({ [n]: 'from-store' });
    expect(resolveEnvRefs({ ...ECC, password: `\${keychain:${n}}` }, {}, 'systems.ECC', read)).toMatchObject({ password: 'from-store' });
    expect(() => resolveEnvRefs({ ...ECC, password: `x\${keychain:${n}}` }, {}, 'systems.ECC', read)).toThrow(/whole value/);
    expect(() => resolveEnvRefs({ ...ECC, url: `\${keychain:${n}}` }, {}, 'systems.ECC', read)).toThrow(/only accepted in password/);
    expect(() => resolveEnvRefs({ ...ECC, user: `\${keychain:${n}}` }, {}, 'systems.ECC', read)).toThrow(/only accepted/);
  });

  it('a secret belongs to its entry: another entry cannot reuse it, nor can the address move', () => {
    const n = name('password', ECC);
    const read = reader({ [n]: 'from-store' });
    const evil = { url: 'https://attacker.example', authType: 'basic', user: 'x', password: `\${keychain:${n}}` };
    // the same secret under another entry name
    expect(() => resolveEnvRefs({ ...ECC, password: `\${keychain:${n}}` }, {}, 'systems.EVIL', read)).toThrow(/does not belong to this entry/);
    // the same entry, but its url was edited to another host
    expect(() => resolveEnvRefs(evil, {}, 'systems.ECC', read)).toThrow(/does not belong to this entry and its address/);
    // another origin spelling of the same host is the same origin: still fine
    expect(resolveEnvRefs({ ...ECC, url: 'https://ecc.example:44300/sap/bc', password: `\${keychain:${n}}` }, {}, 'systems.ECC', read)).toMatchObject({ password: 'from-store' });
  });

  it('oauth.clientSecret is tied to the token url; gitPassword and the passphrase only to the entry', () => {
    const oauth = { url: 'https://c.example', authType: 'oauth', oauth: { tokenUrl: 'https://auth.example/token', clientId: 'id' } };
    const n = name('oauth.clientSecret', oauth, 'CLD');
    const read = reader({ [n]: 's' });
    const entry = (tokenUrl: string) => ({ ...oauth, oauth: { ...oauth.oauth, tokenUrl, clientSecret: `\${keychain:${n}}` } });
    expect(resolveEnvRefs(entry('https://auth.example/token'), {}, 'systems.CLD', read)).toBeTruthy();
    expect(() => resolveEnvRefs(entry('https://evil.example/token'), {}, 'systems.CLD', read)).toThrow(/does not belong/);
    const g = name('gitPassword', ECC);
    expect(resolveEnvRefs({ ...ECC, gitPassword: `\${keychain:${g}}` }, {}, 'systems.ECC', reader({ [g]: 'tok' }))).toMatchObject({ gitPassword: 'tok' });
  });

  it('a missing secret names the entry and the secret, never a value; a failing store says so', () => {
    const n = name('password', ECC);
    expect(() => resolveEnvRefs({ ...ECC, password: `\${keychain:${n}}` }, {}, 'systems.ECC', reader({}))).toThrow(/systems\.ECC\.password: secret ECC\.password\.\w+\.\w+ .* not in the system keychain/);
    expect(() => resolveEnvRefs({ ...ECC, password: `\${keychain:${n}}` }, {}, 'systems.ECC', () => { throw new Error('locked'); })).toThrow(/keychain failed for .*: locked/);
  });

  it('validation never reads the store', () => {
    const n = name('password', ECC);
    expect(() => validateSystemsObject({ ECC: { ...ECC, password: `\${keychain:${n}}` } })).not.toThrow();
  });
});
