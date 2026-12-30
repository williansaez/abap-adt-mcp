/**
 * Eclipse capture (developer mode): a local HTTPS proxy that writes every ADT
 * call Eclipse makes (/sap/bc/adt/...) to a text file, so a missing tool can be
 * built from the real request. Only SAP hosts are opened; every other host
 * passes through as an untouched tunnel. Secrets are removed before writing.
 */
import fs from 'fs';
import http from 'http';
import https from 'https';
import net from 'net';
import path from 'path';
import tls from 'tls';
import zlib from 'zlib';
import type { CaptureCa } from './ca.js';

// Eclipse on S/4HANA Cloud and BTP talks to hosts the systems file does not list (the <tenant>-api host).
// Of hana.ondemand.com only the ABAP environment: its other hosts are BTP applications and sign-in pages.
const SAP_CLOUD = /\.(s4hana\.cloud\.sap|s4hana\.ondemand\.com|abap(-web)?\.[\w-]+\.hana\.ondemand\.com)$/i;
/** True for a host of the systems file or an SAP cloud host. */
export const isSapHost = (host: string, systemHosts: string[]) => systemHosts.includes(host.toLowerCase()) || SAP_CLOUD.test(host);

const SECRET_HEADERS = new Set(['cookie', 'set-cookie', 'authorization', 'x-csrf-token', 'sap-passport', 'proxy-authorization', 'mysapsso2', 'password', 'username']); // the last two: abapGit sends the Git login as headers
const MAX_KEEP = 2_000_000; // bytes of one body kept in memory for the file
const MAX_TEXT = 200_000; // characters of one body written

const headerText = (raw: string[]) => {
  const lines: string[] = [];
  for (let i = 0; i < raw.length; i += 2) lines.push(`${raw[i]}: ${SECRET_HEADERS.has(raw[i].toLowerCase()) ? '<redacted>' : raw[i + 1]}`);
  return lines.join('\n');
};

/** The body as it goes in the file: decoded, CSRF tokens removed, cut at MAX_TEXT. */
export function bodyText(body: Buffer, encoding: string | undefined, cut: boolean): string {
  if (!body.length) return '(empty)';
  if (cut) return `(not kept, larger than ${MAX_KEEP} bytes)`;
  let buf = body;
  try {
    if (encoding === 'gzip') buf = zlib.gunzipSync(body);
    else if (encoding === 'deflate') buf = zlib.inflateSync(body);
    else if (encoding === 'br') buf = zlib.brotliDecompressSync(body);
  } catch { return `(could not decode ${encoding}, ${body.length} bytes)`; }
  if (buf.includes(0)) return `(binary, ${buf.length} bytes)`;
  // ADT sometimes repeats the CSRF token inside the body; abapGit sends the Git password in it.
  const text = buf.toString('utf8')
    .replace(/(csrf[-_]?token["'=:\s>]+)[^"'<\s&]+/gi, '$1<redacted>')
    .replace(/(<([\w:.-]*passw[\w:.-]*)\b[^>]*>)[^<]*(<\/\2\s*>)/gi, '$1<redacted>$3')
    .replace(/("[\w-]*passw[\w-]*"\s*:\s*")(?:[^"\\]|\\.)*/gi, '$1<redacted>')
    .replace(/(\bpassw\w*=)[^&\s"'<]+/gi, '$1<redacted>');
  return text.length <= MAX_TEXT ? text : `${text.slice(0, MAX_TEXT)}\n... (cut, ${text.length} chars)`;
}

export interface CaptureEntry { file: string; time: string; method: string; url: string; status: number; reqType: string; resType: string }
const indexFile = (dir: string) => path.join(dir, 'index.jsonl');

/** Captured calls, oldest first. */
export function listCaptures(dir: string): CaptureEntry[] {
  let text: string;
  try { text = fs.readFileSync(indexFile(dir), 'utf8'); } catch { return []; }
  return text.split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l) as CaptureEntry]; } catch { return []; } });
}
/** One captured call; the name must come from the index (no path may be passed in). */
export function readCapture(dir: string, file: string): string | undefined {
  if (!/^\d{4,}_[A-Za-z0-9_]+\.txt$/.test(file)) return undefined;
  try { return fs.readFileSync(path.join(dir, file), 'utf8'); } catch { return undefined; }
}
export function clearCaptures(dir: string): void {
  let names: string[];
  try { names = fs.readdirSync(dir); } catch { return; }
  for (const n of names) if (n === 'index.jsonl' || /^\d{4,}_.*\.txt$/.test(n)) fs.rmSync(path.join(dir, n), { force: true });
}

export interface CaptureOptions {
  dir: string; port: number; ca: CaptureCa; intercept: (host: string) => boolean;
  /** Extra roots for the connection to the SAP system (a company CA, or a test server). */
  upstreamCa?: (string | Buffer)[];
}
export interface CaptureHandle { port: number; close(): Promise<void> }

export function startCapture(o: CaptureOptions): Promise<CaptureHandle> {
  fs.mkdirSync(o.dir, { recursive: true, mode: 0o700 });
  let seq = listCaptures(o.dir).length;
  const agent = new https.Agent({ keepAlive: true, ...(o.upstreamCa ? { ca: [...tls.rootCertificates, ...o.upstreamCa] } : {}) });
  const sockets = new Set<net.Socket>();

  const record = (method: string, url: string, reqRaw: string[], reqBody: Buffer, reqCut: boolean, res: http.IncomingMessage, resBody: Buffer, resCut: boolean) => {
    const pathname = new URL(url).pathname;
    if (!pathname.includes('/sap/bc/adt') || !o.intercept(new URL(url).hostname)) return;
    const ticket = pathname.includes('/security/reentranceticket'); // the answer is a logon ticket
    if (method === 'GET' && pathname.startsWith('/sap/bc/adt/discovery')) return; // every logon sends it
    const slug = pathname.replace('/sap/bc/adt/', '').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 80).replace(/^_+|_+$/g, '');
    const file = `${String(++seq).padStart(4, '0')}_${method}_${slug}.txt`;
    const reqHeaders = (k: string) => { const i = reqRaw.findIndex((h, n) => n % 2 === 0 && h.toLowerCase() === k); return i < 0 ? undefined : reqRaw[i + 1]; };
    try {
      fs.writeFileSync(path.join(o.dir, file),
        `${method} ${url}\n\n${headerText(reqRaw)}\n\n${bodyText(reqBody, reqHeaders('content-encoding'), reqCut)}\n` +
        `\n=== RESPONSE ${res.statusCode} ${res.statusMessage}\n\n${headerText(res.rawHeaders)}\n\n${ticket ? '(not kept: logon ticket)' : bodyText(resBody, res.headers['content-encoding'], resCut)}\n`, { mode: 0o600 });
      fs.appendFileSync(indexFile(o.dir), JSON.stringify({ file, time: new Date().toISOString(), method, url, status: res.statusCode, reqType: reqHeaders('content-type') || '', resType: res.headers['content-type'] || '' }) + '\n', { mode: 0o600 });
    } catch { /* a full disk must not break Eclipse */ }
  };

  // Keeps the first MAX_KEEP bytes of a stream while it flows on.
  const keep = (stream: NodeJS.ReadableStream) => {
    const k = { chunks: [] as Buffer[], size: 0, cut: false, body: () => Buffer.concat(k.chunks) };
    stream.on('data', (c: Buffer) => { if (k.cut) return; k.size += c.length; if (k.size > MAX_KEEP) { k.cut = true; k.chunks = []; } else k.chunks.push(c); });
    return k;
  };

  const forward = (req: http.IncomingMessage, res: http.ServerResponse, target: URL) => {
    const headers = { ...req.headers };
    delete headers['proxy-connection'];
    const sent = keep(req);
    const up = (target.protocol === 'https:' ? https : http).request(target, { method: req.method, headers, ...(target.protocol === 'https:' ? { agent } : {}) }, (ur) => {
      const got = keep(ur);
      res.writeHead(ur.statusCode || 502, ur.statusMessage, ur.rawHeaders);
      ur.pipe(res);
      // The system cut the answer short: end the client's side too, or it waits for the rest forever.
      ur.on('close', () => { if (!ur.complete) res.destroy(); });
      ur.on('end', () => record(req.method || 'GET', target.href, req.rawHeaders, sent.body(), sent.cut, ur, got.body(), got.cut));
    });
    up.on('error', (e) => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' }); res.end(`abap-adt-mcp capture: ${e.message}`); });
    res.on('close', () => { if (!res.writableFinished) up.destroy(); });
    req.pipe(up);
  };

  // Decrypted connections are fed into this server; it never listens itself.
  const inner = http.createServer((req, res) => {
    const s = req.socket as tls.TLSSocket & { capHost?: string };
    // Appended, not resolved: a path such as //other/x would otherwise name another host and take the logon there.
    const asked = req.url || '/';
    if (!asked.startsWith('/')) { res.writeHead(400).end(); return; }
    forward(req, res, new URL(`https://${s.capHost}${asked}`));
  });
  const server = http.createServer((req, res) => {
    // Plain HTTP through the proxy: the request line carries the full URL.
    let target: URL;
    try { target = new URL(req.url || ''); if (target.protocol !== 'http:') throw new Error(); } catch { res.writeHead(400).end(); return; }
    forward(req, res, target);
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  server.on('connect', (req, sock: net.Socket, head: Buffer) => {
    const at = (req.url || '').lastIndexOf(':');
    const host = (req.url || '').slice(0, at), port = Number((req.url || '').slice(at + 1)) || 443;
    sock.on('error', () => {});
    // An error here must end this connection, not the application.
    try {
    if (!(port > 0 && port < 65536)) throw new Error('port');
    if (!o.intercept(host)) {
      const up = net.connect(port, host, () => { sock.write('HTTP/1.1 200 Connection Established\r\n\r\n'); up.write(head); up.pipe(sock); sock.pipe(up); });
      sockets.add(up); up.on('close', () => sockets.delete(up));
      up.on('error', () => sock.destroy());
      return;
    }
    sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head.length) sock.unshift(head);
    const secure = new tls.TLSSocket(sock, { isServer: true, ...o.ca.leaf(host) }) as tls.TLSSocket & { capHost?: string };
    secure.capHost = port === 443 ? host : `${host}:${port}`;
    secure.on('error', () => {});
    inner.emit('connection', secure);
    } catch { sock.destroy(); }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port, '127.0.0.1', () => resolve({
      port: (server.address() as net.AddressInfo).port,
      close: () => new Promise<void>((done) => { agent.destroy(); for (const s of sockets) s.destroy(); server.close(() => done()); }),
    }));
  });
}
