/**
 * Every key of a systems.json entry the server reads, for the console to edit.
 * Tests compare this list with the parsers (systems.ts, policy.ts, tls.ts), so
 * a new key in the server without a field here fails the build.
 *
 * - protected: cannot be changed from a console the agent opened. These keys
 *   widen or narrow what the agent may do (policy), weaken TLS, or make this
 *   computer run code (sso2.command, rfc.sdkPath, tls files).
 * - secret: written as a ${env:VAR} or ${keychain:NAME} reference; typed text goes to the system's secret store.
 * - when: the field applies only to these sign-in types or transport.
 */
import type { AuthType } from '../lib/systems.js';

export type FieldGroup = 'connection' | 'signIn' | 'tls' | 'rfc' | 'policy' | 'git';
export type FieldType = 'string' | 'boolean' | 'list' | 'enum' | 'number';

export interface Field {
  key: string;
  group: FieldGroup;
  type: FieldType;
  options?: string[];
  required?: boolean;
  protected?: boolean;
  secret?: boolean;
  /** Validation pattern for string fields (also used by the page). */
  pattern?: string;
  when?: { authType?: AuthType[]; transport?: 'rfc' };
  /** docs/CONFIGURATION.md anchor with the full explanation. */
  doc?: string;
}

const RFC = { transport: 'rfc' as const };
const P = { protected: true, group: 'policy' as const, doc: '3-policy-in-depth' };

export const FIELDS: Field[] = [
  // connection
  { key: 'url', group: 'connection', type: 'string', required: true },
  { key: 'client', group: 'connection', type: 'string', pattern: '^\\d{3}$' },
  { key: 'language', group: 'connection', type: 'string', pattern: '^[A-Za-z]{2}$' },
  { key: 'default', group: 'connection', type: 'boolean' },
  { key: 'expect.sid', group: 'connection', type: 'string', protected: true, pattern: '^[A-Za-z0-9]{3}$' },
  { key: 'expect.user', group: 'connection', type: 'string', protected: true },
  { key: 'transport', group: 'connection', type: 'enum', options: ['http', 'rfc'] },
  // sign-in
  { key: 'authType', group: 'signIn', type: 'enum', options: ['sso', 'sso2', 'basic', 'oauth'] },
  { key: 'user', group: 'signIn', type: 'string', when: { authType: ['basic'] } },
  { key: 'password', group: 'signIn', type: 'string', secret: true, when: { authType: ['basic'] } },
  { key: 'oauth.tokenUrl', group: 'signIn', type: 'string', when: { authType: ['oauth'] } },
  { key: 'oauth.clientId', group: 'signIn', type: 'string', when: { authType: ['oauth'] } },
  { key: 'oauth.clientSecret', group: 'signIn', type: 'string', secret: true, when: { authType: ['oauth'] } },
  { key: 'oauth.scope', group: 'signIn', type: 'string', when: { authType: ['oauth'] } },
  { key: 'sso2.command', group: 'signIn', type: 'string', protected: true, when: { authType: ['sso2'] } },
  { key: 'sso2.args', group: 'signIn', type: 'list', protected: true, when: { authType: ['sso2'] } },
  { key: 'sso2.timeoutMs', group: 'signIn', type: 'number', when: { authType: ['sso2'] } },
  // TLS
  { key: 'insecureTls', group: 'tls', type: 'boolean', protected: true },
  { key: 'tls.ca', group: 'tls', type: 'string', protected: true },
  { key: 'tls.servername', group: 'tls', type: 'string', protected: true },
  { key: 'tls.cert', group: 'tls', type: 'string', protected: true },
  { key: 'tls.key', group: 'tls', type: 'string', protected: true },
  { key: 'tls.pfx', group: 'tls', type: 'string', protected: true },
  { key: 'tls.passphrase', group: 'tls', type: 'string', protected: true, secret: true },
  // RFC (SAP_BASIS below 7.51)
  { key: 'rfc.ashost', group: 'rfc', type: 'string', when: RFC },
  { key: 'rfc.sysnr', group: 'rfc', type: 'string', pattern: '^\\d{2}$', when: RFC },
  { key: 'rfc.mshost', group: 'rfc', type: 'string', when: RFC },
  { key: 'rfc.sysid', group: 'rfc', type: 'string', when: RFC },
  { key: 'rfc.group', group: 'rfc', type: 'string', when: RFC },
  { key: 'rfc.msserv', group: 'rfc', type: 'string', when: RFC },
  { key: 'rfc.saprouter', group: 'rfc', type: 'string', when: RFC },
  { key: 'rfc.gwhost', group: 'rfc', type: 'string', when: RFC },
  { key: 'rfc.gwserv', group: 'rfc', type: 'string', when: RFC },
  { key: 'rfc.sdkPath', group: 'rfc', type: 'string', protected: true, when: RFC },
  { key: 'rfc.sessions', group: 'rfc', type: 'enum', options: ['split', 'single'], when: RFC },
  // policy
  { key: 'policy.readOnly', type: 'boolean', ...P },
  { key: 'policy.deniedTools', type: 'list', ...P },
  { key: 'policy.allowDataPreview', type: 'boolean', ...P },
  { key: 'policy.allowFreeSql', type: 'boolean', ...P },
  { key: 'policy.deniedTables', type: 'list', ...P },
  { key: 'policy.allowedTables', type: 'list', ...P },
  { key: 'policy.allowedPackages', type: 'list', ...P },
  { key: 'policy.allowedTransports', type: 'list', ...P },
  { key: 'policy.allowedExportPackages', type: 'list', ...P },
  // abapGit
  { key: 'gitUser', group: 'git', type: 'string' },
  { key: 'gitPassword', group: 'git', type: 'string', secret: true },
];

export const fieldByKey = (key: string): Field | undefined => FIELDS.find((f) => f.key === key);

const get = (obj: any, key: string) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);

export const SECRET_FIELDS = FIELDS.filter((f) => f.secret).map((f) => f.key);
export const PROTECTED_FIELDS = FIELDS.filter((f) => f.protected).map((f) => f.key);
export const isEnvRef = (v: unknown) => typeof v === 'string' && /^\$\{(?:env:)?[A-Za-z_][A-Za-z0-9_]*\}$/.test(v);
/** ${keychain:NAME}: the secret sits in the system's own store, the file keeps only this reference. */
export const isKeychainRef = (v: unknown) => typeof v === 'string' && /^\$\{keychain:[A-Za-z0-9][A-Za-z0-9._/-]{0,119}\}$/.test(v);
/** A value that is a reference, not a secret in clear. */
export const isSecretRef = (v: unknown) => isEnvRef(v) || isKeychainRef(v);
export { get as getField };
