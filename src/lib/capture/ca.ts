/**
 * The certificate authority of the Eclipse capture (developer mode). The proxy
 * signs one certificate per SAP host with it, and Eclipse trusts it only through
 * the truststore file written here: nothing is added to the operating system.
 * Node cannot create X.509 certificates, so the DER is written by hand.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import tls from 'tls';

const len = (n: number) => (n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]));
const tlv = (tag: number, ...parts: Buffer[]) => { const b = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), len(b.length), b]); };
const seq = (...p: Buffer[]) => tlv(0x30, ...p);
const octet = (b: Buffer) => tlv(4, b);
const TRUE = tlv(1, Buffer.from([0xff]));
const NULL = Buffer.from([5, 0]);
const int = (b: Buffer) => tlv(2, b[0] & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b);
function oid(dotted: string) {
  const a = dotted.split('.').map(Number);
  const bytes = [a[0] * 40 + a[1]];
  for (const v of a.slice(2)) {
    const part = [v & 127];
    for (let x = v >>> 7; x; x >>>= 7) part.unshift((x & 127) | 128);
    bytes.push(...part);
  }
  return tlv(6, Buffer.from(bytes));
}
// UTCTime: two-digit year, valid until 2049.
const time = (d: Date) => tlv(0x17, Buffer.from(d.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z'));
const name = (cn: string) => seq(tlv(0x31, seq(oid('2.5.4.3'), tlv(0x0c, Buffer.from(cn)))));
const SHA256_RSA = seq(oid('1.2.840.113549.1.1.11'), NULL);
const ext = (id: string, critical: boolean, value: Buffer) => seq(oid(id), ...(critical ? [TRUE] : []), octet(value));
const DAY = 86400000;

function certificate(o: { subject: string; issuer: string; days: number; publicKey: crypto.KeyObject; signer: crypto.KeyObject; extensions: Buffer[] }): Buffer {
  const serial = crypto.randomBytes(16);
  serial[0] = (serial[0] & 0x7f) | 0x40; // positive, and never a leading zero byte: DER refuses a padded INTEGER
  const tbs = seq(
    tlv(0xa0, int(Buffer.from([2]))), // version 3
    int(serial), SHA256_RSA, name(o.issuer),
    seq(time(new Date(Date.now() - DAY)), time(new Date(Date.now() + o.days * DAY))),
    name(o.subject),
    o.publicKey.export({ type: 'spki', format: 'der' }),
    tlv(0xa3, seq(...o.extensions)),
  );
  return seq(tbs, SHA256_RSA, tlv(3, Buffer.from([0]), crypto.sign('sha256', tbs, o.signer)));
}

export const pem = (der: Buffer) => `-----BEGIN CERTIFICATE-----\n${der.toString('base64').replace(/(.{64})/g, '$1\n').trimEnd()}\n-----END CERTIFICATE-----\n`;
const der = (pemText: string) => Buffer.from(pemText.replace(/-----[^-]+-----|\s/g, ''), 'base64');

const CA_NAME = 'abap-adt-mcp capture (this computer only)';
const STORE_PASSWORD = 'changeit'; // Java's own default; the file holds public certificates only.

export interface CaptureCa {
  certPem: string;
  /** The Java truststore Eclipse is opened with: this CA plus the public roots Node ships. */
  truststore: string;
  truststorePassword: string;
  /** Key and certificate for a TLS server that stands in for `host`. */
  leaf(host: string): { key: string; cert: string };
}

/**
 * A JKS file of trusted certificates. Format: magic, version 2, count, entries
 * (tag 2, alias, time, "X.509", certificate), then SHA-1 over the password in
 * UTF-16BE, the text "Mighty Aphrodite" and everything before.
 */
export function jks(certs: Buffer[], password: string): Buffer {
  const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const utf = (s: string) => { const b = Buffer.from(s); const l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); };
  const stamp = Buffer.alloc(8); stamp.writeBigUInt64BE(BigInt(Date.now()));
  const body = Buffer.concat([
    Buffer.from('feedfeed', 'hex'), u32(2), u32(certs.length),
    ...certs.flatMap((c, i) => [u32(2), utf(`cert${i}`), stamp, utf('X.509'), u32(c.length), c]),
  ]);
  const digest = crypto.createHash('sha1').update(Buffer.from(password, 'utf16le').swap16()).update('Mighty Aphrodite').update(body).digest();
  return Buffer.concat([body, digest]);
}

/** Loads the CA from `dir`, creating it (and the truststore) the first time. */
export function loadCa(dir: string): CaptureCa {
  const keyFile = path.join(dir, 'ca-key.pem'), certFile = path.join(dir, 'ca.pem'), truststore = path.join(dir, 'truststore.jks');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  let caKey: crypto.KeyObject, caCert: Buffer;
  try {
    caKey = crypto.createPrivateKey(fs.readFileSync(keyFile, 'utf8'));
    caCert = der(fs.readFileSync(certFile, 'utf8'));
    if (new Date(new crypto.X509Certificate(caCert).validTo).getTime() < Date.now() + 30 * DAY) throw new Error('expiring');
  } catch {
    const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    caKey = pair.privateKey;
    caCert = certificate({
      subject: CA_NAME, issuer: CA_NAME, days: 3650, publicKey: pair.publicKey, signer: caKey,
      extensions: [ext('2.5.29.19', true, seq(TRUE)), ext('2.5.29.15', true, tlv(3, Buffer.from([1, 0x06])))], // CA; may sign certificates and CRLs
    });
    fs.writeFileSync(keyFile, caKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    fs.writeFileSync(certFile, pem(caCert), { mode: 0o600 });
    fs.rmSync(truststore, { force: true });
  }
  if (!fs.existsSync(truststore)) fs.writeFileSync(truststore, jks([caCert, ...tls.rootCertificates.map(der)], STORE_PASSWORD), { mode: 0o600 });

  // One key for every host certificate: generating a key is the slow part.
  const leafPair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const leafKey = leafPair.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  const leaves = new Map<string, string>();
  return {
    certPem: pem(caCert), truststore, truststorePassword: STORE_PASSWORD,
    leaf(host) {
      let cert = leaves.get(host);
      if (!cert) {
        // shortcut: DNS names only, an IP address as host gets a certificate Java rejects; add an iPAddress name if a system is reached by IP.
        cert = pem(certificate({
          subject: host.slice(0, 64), issuer: CA_NAME, days: 365, publicKey: leafPair.publicKey, signer: caKey,
          extensions: [ext('2.5.29.17', false, seq(tlv(0x82, Buffer.from(host)))), ext('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1')))], // subjectAltName; serverAuth
        }));
        leaves.set(host, cert);
      }
      return { key: leafKey, cert };
    },
  };
}
