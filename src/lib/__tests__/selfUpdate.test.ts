import { assetFor, bundleOf, newer, sumFor } from '../selfUpdate';

describe('selfUpdate', () => {
  it('names the release file of each computer, and none where the release has none', () => {
    expect(assetFor('darwin', 'arm64')).toBe('abap-adt-mcp-mac-arm64.dmg');
    expect(assetFor('darwin', 'x64')).toBe('abap-adt-mcp-mac-x64.dmg');
    expect(assetFor('win32', 'x64')).toBe('abap-adt-mcp-win-x64.zip');
    expect(assetFor('win32', 'arm64')).toBe('abap-adt-mcp-win-x64.zip'); // runs under emulation, as the setup program allows
    expect(assetFor('linux', 'x64')).toBeUndefined();
    expect(assetFor('win32', 'ia32')).toBeUndefined();
  });

  it('reads the hash of one file from SHA256SUMS, and nothing for a name it does not list', () => {
    const a = 'a'.repeat(64), b = 'B'.repeat(64);
    const sums = `${a}  abap-adt-mcp-mac-arm64.dmg\r\n${b} *abap-adt-mcp-win-x64.zip\n`;
    expect(sumFor(sums, 'abap-adt-mcp-mac-arm64.dmg')).toBe(a);
    expect(sumFor(sums, 'abap-adt-mcp-win-x64.zip')).toBe('b'.repeat(64));
    expect(sumFor(sums, 'abap-adt-mcp-mac-x64.dmg')).toBeUndefined();
    expect(sumFor('not a sum  abap-adt-mcp-mac-arm64.dmg', 'abap-adt-mcp-mac-arm64.dmg')).toBeUndefined();
  });

  it('compares versions by number', () => {
    expect(newer('v3.1.0', '3.0.1')).toBe(true);
    expect(newer('3.0.10', '3.0.9')).toBe(true);
    expect(newer('3.0.1', '3.0.1')).toBe(false);
    expect(newer('3.0.0', '3.0.1')).toBe(false);
  });

  it('finds the application bundle the program runs from', () => {
    expect(bundleOf('/Applications/ABAP ADT MCP.app/Contents/Resources/abap-adt-mcp')).toBe('/Applications/ABAP ADT MCP.app');
    expect(bundleOf('/Users/me/.abap-adt-mcp/bin/abap-adt-mcp')).toBeUndefined();
  });
});
