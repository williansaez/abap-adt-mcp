export type StartupMode = 'version' | 'check' | 'console' | 'install' | 'uninstall' | 'connect' | 'server';

/**
 * What this process should be. A host launches the server with pipes, so no
 * arguments and a non-terminal stdin stay the MCP server exactly as before; a
 * double click (or `ui`) gets a terminal and opens the local console.
 */
export function startupMode(argv: string[], stdinIsTTY: boolean, env: NodeJS.ProcessEnv = process.env): StartupMode {
  const args = argv.slice(2);
  if (args.includes('--version')) return 'version';
  if (args.includes('--check')) return 'check';
  if (args[0] === 'install') return 'install';
  if (args[0] === 'uninstall') return 'uninstall';
  if (args[0] === 'ui') return 'console';
  if (args[0] === 'connect') return 'connect';
  // MCP_HTTP_PORT means the HTTP server, also in a terminal or `docker run -it`.
  if (args.length === 0 && stdinIsTTY && !env.MCP_HTTP_PORT) return 'console';
  return 'server';
}
