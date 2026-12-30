import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import https from 'https';
import os from 'os';
import path from 'path';
import tls from 'tls';
import zlib from 'zlib';
import { jks, loadCa } from '../ca';
import { eclipseCommand } from '../eclipse';
import { bodyText, clearCaptures, isSapHost, listCaptures, readCapture, startCapture } from '../proxy';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cap-'));

// One request through the proxy: CONNECT, then TLS that trusts only `ca`.
function viaProxy(proxyPort: number, target: string, ca: string | undefined, opts: https.RequestOptions, body?: string): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const c = http.request({ host: '127.0.0.1', port: proxyPort, method: 'CONNECT', path: target });
    c.on('error', reject);
    c.on('connect', (_res, socket) => {
      const [host] = target.split(':');
      const secure = tls.connect({ socket, servername: host, ...(ca ? { ca } : { rejectUnauthorized: false }) }, () => {
        const r = https.request({ ...opts, host, createConnection: () => secure }, (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (d) => chunks.push(d));
          res.on('end', () => { secure.destroy(); resolve({ status: res.statusCode!, headers: res.headers, text: Buffer.concat(chunks).toString('latin1') }); });
        });
        r.on('error', reject);
        r.end(body);
      });
      secure.on('error', reject);
    });
    c.end();
  });
}

describe('capture CA', () => {
  it('every certificate it signs is valid DER, whatever the serial', () => {
    const ca = loadCa(tmp());
    const random = jest.spyOn(crypto, 'randomBytes') as unknown as jest.SpyInstance<Buffer, [number]>;
    for (const first of [0x00, 0x80, 0xff]) {
      random.mockImplementationOnce((n: number) => Buffer.alloc(n, first));
      expect(() => new crypto.X509Certificate(ca.leaf(`h${first}.example`).cert)).not.toThrow();
    }
    random.mockRestore();
  });

  it('creates a CA once and signs host certificates the CA verifies', () => {
    const dir = tmp();
    const ca = loadCa(dir);
    const caCert = new crypto.X509Certificate(ca.certPem);
    expect(caCert.ca).toBe(true);
    const leaf = new crypto.X509Certificate(ca.leaf('dev.example.com').cert);
    expect(leaf.verify(caCert.publicKey)).toBe(true);
    expect(leaf.checkHost('dev.example.com')).toBe('dev.example.com');
    expect(leaf.checkHost('other.example.com')).toBeUndefined();
    expect(loadCa(dir).certPem).toBe(ca.certPem); // reused, not regenerated
    expect(fs.statSync(path.join(dir, 'ca-key.pem')).mode & 0o077).toBe(0);
  });

  it('writes a truststore with the JKS magic and a valid digest', () => {
    const store = jks([Buffer.from('abc')], 'changeit');
    expect(store.subarray(0, 4).toString('hex')).toBe('feedfeed');
    expect(store.readUInt32BE(8)).toBe(1);
    const body = store.subarray(0, store.length - 20);
    const digest = crypto.createHash('sha1').update(Buffer.from('changeit', 'utf16le').swap16()).update('Mighty Aphrodite').update(body).digest();
    expect(store.subarray(-20).equals(digest)).toBe(true);
  });
});

describe('eclipse launch', () => {
  const ca = { truststore: '/d/truststore.jks', truststorePassword: 'changeit' };
  it('passes the truststore on the command line and keeps the options of eclipse.ini', () => {
    const mac = eclipseCommand('darwin', '/Applications/Eclipse.app', ca);
    expect(mac.cmd).toBe('open');
    expect(mac.args.slice(0, 5)).toEqual(['-a', '/Applications/Eclipse.app', '--args', '--launcher.appendVmargs', '-vmargs']);
    expect(mac.args).toContain('-Djavax.net.ssl.trustStore=/d/truststore.jks');
    const win = eclipseCommand('win32', 'C:\\eclipse\\eclipse.exe', ca);
    expect(win.cmd).toBe('C:\\eclipse\\eclipse.exe');
    expect(win.args[0]).toBe('--launcher.appendVmargs');
  });
});

describe('capture proxy', () => {
  it('knows SAP hosts', () => {
    expect(isSapHost('my1-api.s4hana.cloud.sap', [])).toBe(true);
    expect(isSapHost('x.abap.eu10.hana.ondemand.com', [])).toBe(true);
    expect(isSapHost('dev.corp.example', ['dev.corp.example'])).toBe(true);
    expect(isSapHost('accounts.google.com', ['dev.corp.example'])).toBe(false);
    expect(isSapHost('mytenant.authentication.eu10.hana.ondemand.com', [])).toBe(false);
    expect(isSapHost('someapp.cfapps.eu10.hana.ondemand.com', [])).toBe(false);
  });

  it('decodes bodies and removes CSRF tokens', () => {
    expect(bodyText(zlib.gzipSync('<a csrf-token="SECRET"/>'), 'gzip', false)).toBe('<a csrf-token="<redacted>"/>');
    expect(bodyText(Buffer.from('<abapgitrepo:remotePassword>s3cret</abapgitrepo:remotePassword><password>p2</password><user>u</user>'), undefined, false))
      .toBe('<abapgitrepo:remotePassword><redacted></abapgitrepo:remotePassword><password><redacted></password><user>u</user>');
    expect(bodyText(Buffer.from('{"user":"u","password":"a\\"b","x":1} password=abc&u=1'), undefined, false)).toBe('{"user":"u","password":"<redacted>","x":1} password=<redacted>&u=1');
    expect(bodyText(Buffer.from([0, 1, 2]), undefined, false)).toBe('(binary, 3 bytes)');
    expect(bodyText(Buffer.alloc(0), undefined, false)).toBe('(empty)');
  });

  it('ends the client side when the system cuts an answer short', async () => {
    const dir = tmp();
    const sap = http.createServer((_req, res) => { res.writeHead(200, { 'content-length': '1000' }); res.write('part'); setTimeout(() => res.socket!.destroy(), 50); });
    await new Promise<void>((r) => sap.listen(0, '127.0.0.1', r));
    const proxy = await startCapture({ dir, port: 0, ca: loadCa(path.join(dir, 'ca')), intercept: () => false });
    try {
      const outcome = await new Promise<string>((done) => {
        const q = http.request({ host: '127.0.0.1', port: proxy.port, path: `http://127.0.0.1:${(sap.address() as any).port}/x` }, (r) => { r.resume(); r.on('error', () => undefined); r.on('close', () => done(r.complete ? 'complete' : 'cut')); });
        q.end();
      });
      expect(outcome).toBe('cut');
    } finally { await proxy.close(); await new Promise((r) => sap.close(r)); }
  });

  it('records ADT calls of an opened host without secrets, and tunnels the rest untouched', async () => {
    const dir = tmp();
    const ca = loadCa(path.join(dir, 'ca'));
    // The "SAP system": a TLS server with its own certificate, which the proxy must reach as a client.
    const origin = loadCa(path.join(dir, 'origin'));
    const sap = https.createServer(origin.leaf('localhost'), (req, res) => {
      let b = ''; req.on('data', (d) => (b += d));
      req.on('end', () => {
        res.setHeader('set-cookie', ['SAP_SESSIONID=topsecret', 'sap-usercontext=x']);
        res.setHeader('content-type', 'application/xml');
        res.setHeader('content-encoding', 'gzip');
        res.end(zlib.gzipSync(`<echo path="${req.url}" body="${b}"/>`));
      });
    });
    await new Promise<void>((r) => sap.listen(0, '127.0.0.1', r));
    const sapPort = (sap.address() as any).port;
    const capDir = path.join(dir, 'out');
    let open = true;
    const proxy = await startCapture({ dir: capDir, port: 0, ca, intercept: () => open, upstreamCa: [origin.certPem] });
    try {
      const r = await viaProxy(proxy.port, `localhost:${sapPort}`, ca.certPem, {
        method: 'POST', path: '/sap/bc/adt/checkruns?reporters=abapCheckRun',
        headers: { cookie: 'SAP_SESSIONID=topsecret', 'x-csrf-token': 'tok123', 'content-type': 'application/xml', Password: 'Z2l0cHc=', Username: 'gituser' },
      }, '<check/>');
      expect(r.status).toBe(200);
      expect(zlib.gunzipSync(Buffer.from(r.text, 'latin1')).toString()).toContain('body="<check/>"'); // passed through still gzipped
      expect(r.headers['set-cookie']).toHaveLength(2);

      await viaProxy(proxy.port, `localhost:${sapPort}`, ca.certPem, { method: 'GET', path: '/sap/bc/adt/discovery' });
      await viaProxy(proxy.port, `localhost:${sapPort}`, ca.certPem, { method: 'GET', path: '/sap/public/ping' });

      // A path that reads like another host stays on the opened host.
      const steered = await viaProxy(proxy.port, `localhost:${sapPort}`, ca.certPem, { method: 'GET', path: '//other.invalid/x' });
      expect(steered.status).toBe(200);
      expect(zlib.gunzipSync(Buffer.from(steered.text, 'latin1')).toString()).toContain('path="//other.invalid/x"');
      expect((await viaProxy(proxy.port, `localhost:${sapPort}`, ca.certPem, { method: 'GET', path: 'https://other.invalid/x' })).status).toBe(400);

      const list = listCaptures(capDir);
      expect(list).toHaveLength(1); // discovery and non-ADT paths are not kept
      expect(list[0]).toMatchObject({ method: 'POST', status: 200, file: '0001_POST_checkruns.txt', resType: 'application/xml' });
      const text = readCapture(capDir, list[0].file)!;
      expect(text).toContain(`POST https://localhost:${sapPort}/sap/bc/adt/checkruns?reporters=abapCheckRun`);
      expect(text).toContain('<check/>');
      expect(text).toContain('<echo path='); // response written decoded
      expect(text).not.toMatch(/topsecret|tok123|Z2l0cHc|gituser/);
      expect(text).toContain('x-csrf-token: <redacted>');
      expect(readCapture(capDir, '../ca/ca-key.pem')).toBeUndefined();

      // A host that is not opened: the client sees the origin's own certificate, and nothing is written.
      open = false;
      await expect(viaProxy(proxy.port, `localhost:${sapPort}`, ca.certPem, { method: 'GET', path: '/sap/bc/adt/x' })).rejects.toThrow();
      const t = await viaProxy(proxy.port, `localhost:${sapPort}`, origin.certPem, { method: 'GET', path: '/sap/bc/adt/x' });
      expect(t.status).toBe(200);
      expect(listCaptures(capDir)).toHaveLength(1);

      clearCaptures(capDir);
      expect(listCaptures(capDir)).toEqual([]);
      expect(fs.readdirSync(capDir)).toEqual([]);
    } finally {
      await proxy.close();
      await new Promise((r) => sap.close(r));
    }
  });
});
