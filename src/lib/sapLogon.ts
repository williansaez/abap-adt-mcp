/**
 * Read SAP Logon (SAP GUI) landscapes to propose systems.json entries.
 *
 * SAP GUI for Windows keeps them in %APPDATA%\SAP\Common\SAPUILandscape.xml,
 * SAP GUI for Java (macOS) in ~/Library/Preferences/SAP/SAPGUILandscape.xml;
 * both may include global landscapes by URL. The landscape knows the
 * application server and instance number but not the client nor the HTTPS
 * port of the ICM, so every proposal is a guess the user confirms with the
 * connection test. Read-only: nothing here writes or contacts a system.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export interface LogonService {
  systemId: string;
  description: string;
  host?: string;
  sysnr?: string;
  router?: string;
  messageServer?: { host: string; group: string };
}

export interface Proposal {
  name: string;
  systemId: string;
  description: string;
  entry: { url?: string };
  needsUrl: boolean;
  exists: boolean;
  /** 'saprouter': reached through a SAProuter, HTTPS may need another host; 'messageServer': logon group, no application server known. */
  notes: Array<'saprouter' | 'messageServer'>;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
  if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  return ENTITIES[e] ?? m;
});

/** Attributes of every <tag ...> element, in document order. */
function elements(xml: string, tag: string): Array<Record<string, string>> {
  const out: Array<Record<string, string>> = [];
  for (const m of xml.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'g'))) {
    const attrs: Record<string, string> = {};
    for (const a of m[1].matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decode(a[3] ?? a[4] ?? '');
    out.push(attrs);
  }
  return out;
}

export function parseLandscape(xml: string): { services: LogonService[]; includes: string[] } {
  const routers = new Map(elements(xml, 'Router').map((r) => [r.uuid, (r.router || r.name || '').trim()]));
  const servers = new Map(elements(xml, 'Messageserver').map((m) => [m.uuid, m]));
  const services: LogonService[] = [];
  for (const s of elements(xml, 'Service')) {
    if ((s.type || 'SAPGUI').toUpperCase() !== 'SAPGUI') continue;
    const svc: LogonService = { systemId: (s.systemid || '').trim().toUpperCase(), description: (s.name || '').trim() };
    if (s.routerid && routers.get(s.routerid)) svc.router = routers.get(s.routerid);
    const ms = s.msid ? servers.get(s.msid) : undefined;
    if (ms) {
      // With a message server, "server" holds the logon group.
      svc.messageServer = { host: ms.host || '', group: s.server || '' };
    } else {
      const m = (s.server || '').trim().match(/^(.+):(\d{2})(\d{2})$/);
      if (m) { svc.host = m[1]; svc.sysnr = m[3]; }
    }
    services.push(svc);
  }
  const includes = elements(xml, 'Include').map((i) => i.url).filter(Boolean);
  return { services, includes };
}

/** Default landscape files of this platform. */
export function landscapeFiles(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): string[] {
  if (platform === 'win32') {
    const appdata = env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return [path.join(appdata, 'SAP', 'Common', 'SAPUILandscape.xml')];
  }
  if (platform === 'darwin') return [path.join(home, 'Library', 'Preferences', 'SAP', 'SAPGUILandscape.xml')];
  return [path.join(home, '.SAPGUI', 'SAPGUILandscape.xml')];
}

/** Read the given landscapes and the local files they include (http includes are skipped: no network here). */
export function readSapLogon(files: string[]): { files: string[]; services: LogonService[] } {
  const read: string[] = [];
  const services: LogonService[] = [];
  const queue = [...files];
  while (queue.length && read.length < 10) {
    const file = queue.shift()!;
    if (read.includes(file)) continue;
    let xml: string;
    try { xml = fs.readFileSync(file, 'utf8'); } catch { continue; }
    read.push(file);
    const parsed = parseLandscape(xml);
    services.push(...parsed.services);
    for (const url of parsed.includes) {
      try { if (url.startsWith('file:')) queue.push(fileURLToPath(url)); } catch { /* a drive letter of another OS */ }
    }
  }
  return { files: read, services };
}

/** systems.json proposals, one per system: name from the SID (unique), url https://host:443NN, never a client (the landscape has none). */
export function proposeEntries(services: LogonService[], existingNames: string[]): Proposal[] {
  const taken = new Set(existingNames.map((n) => n.toUpperCase()));
  const used = new Set<string>();
  // The same system often appears in several landscapes (local and global, or copies): keep its first entry.
  const seen = new Set<string>();
  const unique = services.filter((s) => {
    const key = s.host && s.sysnr ? `${s.host.toLowerCase()}:${s.sysnr}` : s.messageServer ? `ms:${s.messageServer.host.toLowerCase()}:${s.messageServer.group}:${s.systemId}` : undefined;
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique.map((s) => {
    const base = (s.systemId || 'SAP').replace(/[^A-Za-z0-9.-]/g, '') || 'SAP';
    let name = base;
    for (let i = 2; used.has(name.toUpperCase()); i++) name = `${base}_${i}`;
    used.add(name.toUpperCase());
    const notes: Proposal['notes'] = [];
    if (s.router) notes.push('saprouter');
    if (s.messageServer) notes.push('messageServer');
    const url = s.host && s.sysnr ? `https://${s.host}:443${s.sysnr}` : undefined;
    return {
      name,
      systemId: s.systemId,
      description: s.description,
      entry: url ? { url } : {},
      needsUrl: !url,
      exists: taken.has(name.toUpperCase()),
      notes,
    };
  });
}
