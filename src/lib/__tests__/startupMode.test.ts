import { startupMode } from '../startupMode';

describe('startupMode', () => {
  it.each([
    [['node', 'x', '--version'], false, 'version'],
    [['node', 'x', '--check'], true, 'check'],
    [['node', 'x', 'ui'], false, 'console'],
    [['node', 'x', 'ui', '--exit-when-closed'], false, 'console'],
    [['node', 'x', 'install'], true, 'install'],
    [['node', 'x', 'uninstall'], false, 'uninstall'],
    [['node', 'x'], true, 'console'],
    [['node', 'x'], false, 'server'],
    [['node', 'x', '--http'], true, 'server'],
  ] as const)('%j tty=%s -> %s', (argv, tty, mode) => {
    expect(startupMode([...argv], tty)).toBe(mode);
  });
});
