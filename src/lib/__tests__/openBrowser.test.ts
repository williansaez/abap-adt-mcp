import { browserCommand } from '../openBrowser';

describe('browserCommand', () => {
  const url = 'http://127.0.0.1:5/#token=t';
  it('macOS uses open', () => expect(browserCommand(url, 'darwin')).toEqual({ cmd: 'open', args: [url] }));
  it('Windows uses start through cmd', () => expect(browserCommand(url, 'win32')).toEqual({ cmd: 'cmd', args: ['/c', 'start', '""', url] }));
  it('others use xdg-open', () => expect(browserCommand(url, 'linux')).toEqual({ cmd: 'xdg-open', args: [url] }));
});
