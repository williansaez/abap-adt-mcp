export type StartupMode = 'version' | 'check' | 'console' | 'install' | 'uninstall' | 'server';

/**
 * What this process should be. A host launches the server with pipes, so no
 * arguments and a non-terminal stdin stay the MCP server exactly as before; a
 * double click (or `ui`) gets a terminal and opens the local console.
 */
export function startupMode(argv: string[], stdinIsTTY: boolean): StartupMode {
  const args = argv.slice(2);
  if (args.includes('--version')) return 'version';
  if (args.includes('--check')) return 'check';
  if (args[0] === 'install') return 'install';
  if (args[0] === 'uninstall') return 'uninstall';
  if (args[0] === 'ui') return 'console';
  if (args.length === 0 && stdinIsTTY) return 'console';
  return 'server';
}
