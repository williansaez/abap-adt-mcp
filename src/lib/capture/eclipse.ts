/** Opens Eclipse so that it trusts the capture CA. Nothing in Eclipse's own files changes: the trust is passed on the command line. */
import { spawn } from 'child_process';
import type { CaptureCa } from './ca.js';

export function eclipseCommand(platform: NodeJS.Platform, eclipsePath: string, ca: Pick<CaptureCa, 'truststore' | 'truststorePassword'>): { cmd: string; args: string[] } {
  const vm = [
    '--launcher.appendVmargs', '-vmargs', // keep the options of eclipse.ini
    `-Djavax.net.ssl.trustStore=${ca.truststore}`, `-Djavax.net.ssl.trustStorePassword=${ca.truststorePassword}`, '-Djavax.net.ssl.trustStoreType=JKS',
  ];
  return platform === 'darwin' && /\.app\/?$/.test(eclipsePath) ? { cmd: 'open', args: ['-a', eclipsePath, '--args', ...vm] } : { cmd: eclipsePath, args: vm };
}

export function openEclipse(eclipsePath: string, ca: CaptureCa): Promise<void> {
  const { cmd, args } = eclipseCommand(process.platform, eclipsePath, ca);
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}
