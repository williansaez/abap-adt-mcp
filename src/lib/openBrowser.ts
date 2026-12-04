import { spawn } from 'child_process';

/** The OS command that opens a URL in the default browser. */
export function browserCommand(url: string, platform: NodeJS.Platform): { cmd: string; args: string[] } {
  if (platform === 'darwin') return { cmd: 'open', args: [url] };
  // No cmd.exe: its parser would treat & and ^ in a URL as commands. The shell extension handler takes the URL as one argument.
  if (platform === 'win32') return { cmd: 'rundll32', args: ['url.dll,FileProtocolHandler', url] };
  return { cmd: 'xdg-open', args: [url] };
}

/** Show a folder in the file manager of the system (Finder, Explorer). */
export function openFolder(dir: string, platform: NodeJS.Platform = process.platform): void {
  const cmd = platform === 'darwin' ? 'open' : platform === 'win32' ? 'explorer.exe' : 'xdg-open';
  const child = spawn(cmd, [dir], { detached: true, stdio: 'ignore' });
  child.on('error', (e) => console.error(`[abap-adt-mcp] could not open the folder: ${e.message}`));
  child.unref();
}

/** Open the URL in the default browser; failures only go to stderr (the URL is printed elsewhere). */
export function openBrowser(url: string): void {
  // Only web addresses: anything else (file:, javascript:, a path to a program) is never handed to the OS.
  if (!/^https?:\/\/[^\s"<>^`|]+$/i.test(url)) { console.error('[abap-adt-mcp] refused to open a non-http address'); return; }
  const { cmd, args } = browserCommand(url, process.platform);
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
    child.on('error', (e) => console.error(`[abap-adt-mcp] could not open the browser: ${e.message}`));
    child.unref();
  } catch (e: any) {
    console.error(`[abap-adt-mcp] could not open the browser: ${e?.message || e}`);
  }
}
