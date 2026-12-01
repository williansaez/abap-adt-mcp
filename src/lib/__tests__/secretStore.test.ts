import fs from 'fs';
import os from 'os';
import path from 'path';
import { secretStore, Run } from '../secretStore';
import { resolveEnvRefs, validateSystemsObject } from '../systems';

type Call = { cmd: string; args: string[]; input?: string };
const fakeRun = (answer: (c: Call) => { status: number; stdout?: string; stderr?: string }): { run: Run; calls: Call[] } => {
  const calls: Call[] = [];
  return { calls, run: (cmd, args, input) => { const c = { cmd, args, input }; calls.push(c); const a = answer(c); return { status: a.status, stdout: a.stdout ?? '', stderr: a.stderr ?? '', error: undefined }; } };
};
const SECRET = 'Tr1cky $ecret! çã "q"';

describe('secret store backends', () => {
  it('macOS: the value goes through stdin, encoded, never through the arguments', () => {
    const { run, calls } = fakeRun(() => ({ status: 0 }));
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
    for (const bad of ['a b', '-w x', 'a;b', 'a\nb', '', '$(x)']) expect(() => s.set(bad, 'v')).toThrow(/invalid secret name/);
  });

  it('Windows: DPAPI through PowerShell with stdin, one file per secret, nothing readable on disk', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'adt-secrets-'));
    const { run, calls } = fakeRun((c) => c.args.join(' ').includes('ConvertFrom-SecureString') ? { status: 0, stdout: 'ENCRYPTEDBLOB\n' } : { status: 0, stdout: SECRET });
    const s = secretStore('win32', run, home)!;
    s.set('ECC.password', SECRET);
    const file = path.join(home, '.abap-adt-mcp', 'secrets', 'ECC.password.dpapi');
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
  const read = (name: string) => (name === 'ECC.password' ? 'from-store' : undefined);
  it('resolves in secret fields only, and only as the whole value', () => {
    expect(resolveEnvRefs({ password: '${keychain:ECC.password}' }, {}, 'systems.ECC', read)).toEqual({ password: 'from-store' });
    expect(resolveEnvRefs({ oauth: { clientSecret: '${keychain:ECC.password}' } }, {}, 'systems.ECC', read)).toEqual({ oauth: { clientSecret: 'from-store' } });
    expect(() => resolveEnvRefs({ url: 'https://evil.example/${keychain:ECC.password}' }, {}, 'systems.ECC', read)).toThrow(/whole value/);
    expect(() => resolveEnvRefs({ url: '${keychain:ECC.password}' }, {}, 'systems.ECC', read)).toThrow(/only accepted in password/);
    expect(() => resolveEnvRefs({ user: '${keychain:ECC.password}' }, {}, 'systems.ECC', read)).toThrow(/only accepted/);
  });

  it('a missing secret names the entry and the secret, never a value; a failing store says so', () => {
    expect(() => resolveEnvRefs({ password: '${keychain:NOPE.password}' }, {}, 'systems.ECC', read)).toThrow(/systems\.ECC\.password: secret NOPE\.password .* not in the system keychain/);
    expect(() => resolveEnvRefs({ password: '${keychain:ECC.password}' }, {}, 'systems.ECC', () => { throw new Error('locked'); })).toThrow(/keychain failed for ECC\.password: locked/);
  });

  it('validation never reads the store', () => {
    expect(() => validateSystemsObject({ ECC: { url: 'https://e.example', authType: 'basic', user: 'U', password: '${keychain:ECC.password}' } })).not.toThrow();
  });
});
