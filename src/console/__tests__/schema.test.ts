/**
 * The console edits systems.json through this schema. If the server learns a
 * new key and the schema does not list it, these tests fail: the screen can
 * never fall behind the file again.
 */
import { FIELDS, fieldByKey } from '../schema';
import { parsePolicy } from '../../lib/policy';
import { parseTlsConfig } from '../../lib/tls';
import { RFC_KEYS, toSystemConfig } from '../../lib/systems';

const keysIn = (prefix: string) => FIELDS.filter((f) => f.key.startsWith(prefix + '.')).map((f) => f.key.slice(prefix.length + 1)).sort();

describe('console schema covers everything the server reads', () => {
  it('every policy key', () => {
    expect(keysIn('policy')).toEqual(Object.keys(parsePolicy({ readOnly: true })!).sort());
  });

  it('every tls key', () => {
    expect(keysIn('tls')).toEqual(Object.keys(parseTlsConfig({ ca: '/x.pem' })!).sort());
  });

  it('every rfc key', () => {
    expect(keysIn('rfc')).toEqual([...RFC_KEYS].sort());
  });

  it('every oauth and sso2 key', () => {
    const oauth = toSystemConfig('X', { url: 'https://h', authType: 'oauth', oauth: { tokenUrl: 'https://t', clientId: 'c', clientSecret: '${env:S}', scope: 's' } });
    expect(keysIn('oauth')).toEqual(Object.keys(oauth.oauth!).sort());
    const sso2 = toSystemConfig('X', { url: 'https://h', authType: 'sso2', sso2: { command: '/bin/true' } });
    expect(keysIn('sso2')).toEqual(Object.keys(sso2.sso2!).sort());
  });

  it('every top-level key', () => {
    const all = new Set<string>();
    for (const raw of [
      { url: 'https://h', client: '100', language: 'EN', default: true, insecureTls: true, gitUser: 'g', gitPassword: '${env:G}', policy: { readOnly: true }, expect: { sid: 'ABC' }, authType: 'basic', user: 'U', password: '${env:P}', transport: 'rfc', rfc: { ashost: 'h', sysnr: '00' }, tls: { ca: '/x' } },
      { url: 'https://h', authType: 'oauth', oauth: { tokenUrl: 'https://t', clientId: 'c', clientSecret: '${env:S}' } },
      { url: 'https://h', authType: 'sso2', sso2: { command: '/bin/true' } },
    ]) for (const k of Object.keys(toSystemConfig('X', raw))) all.add(k);
    all.delete('name'); // the map key, not a field
    const top = [...new Set(FIELDS.map((f) => f.key.split('.')[0]))].sort();
    expect(top).toEqual([...all].sort());
  });
});

describe('field rules', () => {
  it('secrets are marked and protected fields are the dangerous ones', () => {
    for (const k of ['password', 'gitPassword', 'oauth.clientSecret', 'tls.passphrase']) expect(fieldByKey(k)?.secret).toBe(true);
    for (const k of ['policy.readOnly', 'policy.deniedTables', 'insecureTls', 'tls.ca', 'sso2.command', 'sso2.args', 'rfc.sdkPath']) expect(fieldByKey(k)?.protected).toBe(true);
    for (const k of ['url', 'client', 'rfc.ashost', 'user']) expect(fieldByKey(k)?.protected).toBeFalsy();
  });

  it('every field has a group and a known type', () => {
    for (const f of FIELDS) {
      expect(['connection', 'signIn', 'tls', 'rfc', 'policy', 'git']).toContain(f.group);
      expect(['string', 'boolean', 'list', 'enum', 'number']).toContain(f.type);
      if (f.type === 'enum') expect(f.options?.length).toBeGreaterThan(1);
    }
  });
});
