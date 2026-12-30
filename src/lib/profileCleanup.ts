/**
 * Frees the space of sign-in profiles made before the login window started with
 * --disable-component-update: the browser had downloaded its optional components
 * (about 450 MB) into each one. Only known component folders that hold what a
 * component holds are removed; the session (Default, Local State) is never touched.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const version = (n: string) => /^\d+(\.\d+)+$/.test(n);
// Seen in Microsoft Edge profiles on macOS. A folder with any other content is left alone.
const COMPONENTS: Record<string, (entry: string) => boolean> = {
  component_crx_cache: (n) => /^([0-9a-f]{64}|metadata\.json)$/.test(n),
  'Subresource Filter': (n) => n === 'Indexed Rules' || n === 'Unindexed Rules',
  ...Object.fromEntries(['ProvenanceData', 'ProvenanceDataTensors', 'Edge Entity Extraction', 'WidevineCdm', 'Edge Wallet', 'Edge Shopping',
    'EdgeLanguageDetectionModel', 'Edge Sidebar', 'ZxcvbnData', 'Typosquatting', 'Edge Signal Triggers'].map((n) => [n, version])),
};

/** Whether a browser has the profile open: Chromium keeps SingletonLock (a link to "host-pid"), on Windows an open "lockfile". */
function inUse(profile: string): boolean {
  if (fs.existsSync(path.join(profile, 'lockfile'))) return true;
  let target: string;
  try { target = fs.readlinkSync(path.join(profile, 'SingletonLock')); } catch (e: any) { return e?.code !== 'ENOENT'; }
  const pid = Number(/-(\d+)$/.exec(target)?.[1]);
  if (!pid) return true;
  try { process.kill(pid, 0); return true; } catch (e: any) { return e?.code !== 'ESRCH'; }
}

/** Cleans every profile under ~/.abap-adt-mcp/sso; returns how many it freed. Never throws: what fails is tried at the next start. */
export async function cleanLoginProfiles(home = os.homedir(), env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const root = path.join(home, '.abap-adt-mcp', 'sso');
  // A folder the user chose is theirs, also when it sits in here.
  const own = env.SAP_BROWSER_PROFILE_DIR ? path.resolve(env.SAP_BROWSER_PROFILE_DIR) : undefined;
  let cleaned = 0;
  for (const p of await fs.promises.readdir(root, { withFileTypes: true }).catch(() => [])) {
    const profile = path.join(root, p.name);
    if (!p.isDirectory() || profile === own || inUse(profile)) continue;
    let removed = false;
    for (const c of await fs.promises.readdir(profile, { withFileTypes: true }).catch(() => [])) {
      if (!c.isDirectory() || !Object.prototype.hasOwnProperty.call(COMPONENTS, c.name)) continue;
      const dir = path.join(profile, c.name);
      try {
        const entries = (await fs.promises.readdir(dir)).filter((n) => n !== '.DS_Store');
        if (!entries.every(COMPONENTS[c.name])) continue;
        await fs.promises.rm(dir, { recursive: true, force: true });
        removed = true;
      } catch { /* in use or not ours to delete */ }
    }
    if (removed) cleaned++;
  }
  if (cleaned) console.error(`[abap-adt-mcp] removed downloaded browser components from ${cleaned} sign-in profile(s); the saved sign-ins stay`);
  return cleaned;
}
