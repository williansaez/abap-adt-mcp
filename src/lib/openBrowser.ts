import { spawn } from 'child_process';

/** The OS command that opens a URL in the default browser. */
export function browserCommand(url: string, platform: NodeJS.Platform): { cmd: string; args: string[] } {
  if (platform === 'darwin') return { cmd: 'open', args: [url] };
  if (platform === 'win32') return { cmd: 'cmd', args: ['/c', 'start', '""', url] };
  return { cmd: 'xdg-open', args: [url] };
}

/** Open the URL in the default browser; failures only go to stderr (the URL is printed elsewhere). */
export function openBrowser(url: string): void {
  const { cmd, args } = browserCommand(url, process.platform);
  try {
    // Verbatim on Windows so cmd receives start "" <url> as written.
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: process.platform === 'win32' });
    child.on('error', (e) => console.error(`[abap-adt-mcp] could not open the browser: ${e.message}`));
    child.unref();
  } catch (e: any) {
    console.error(`[abap-adt-mcp] could not open the browser: ${e?.message || e}`);
  }
}
