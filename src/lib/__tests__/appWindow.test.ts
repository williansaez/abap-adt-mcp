import { appWindowCommand } from '../appWindow';

describe('appWindowCommand', () => {
  it('prefers Edge over Chrome, then falls back to Chrome, then none', () => {
    const both = () => true;
    expect(appWindowCommand('http://x/', 'darwin', {}, both)!.cmd).toContain('Microsoft Edge');
    expect(appWindowCommand('http://x/', 'darwin', {}, (p) => p.includes('Chrome'))!.cmd).toContain('Google Chrome');
    expect(appWindowCommand('http://x/', 'darwin', {}, () => false)).toBeUndefined();
  });

  it('passes the url as --app on Windows too', () => {
    const c = appWindowCommand('http://x/', 'win32', { ProgramFiles: 'C:\\PF' }, () => true)!;
    expect(c.cmd).toMatch(/msedge\.exe$/);
    expect(c.args).toEqual(['--app=http://x/']);
  });
});
