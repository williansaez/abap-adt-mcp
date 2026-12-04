import fs from 'fs';
import os from 'os';
import path from 'path';
import { parseLandscape, proposeEntries, landscapeFiles, readSapLogon } from '../sapLogon';

const xml = fs.readFileSync(path.join(__dirname, 'fixtures', 'SAPUILandscape.xml'), 'utf8');

describe('parseLandscape', () => {
  const { services, includes } = parseLandscape(xml);

  it('keeps SAP GUI services only, with entities decoded', () => {
    expect(services.map((s) => s.systemId)).toEqual(['S4D', 'ECC', 'PRD', 'S4D']);
    expect(services[1].description).toBe('ECC & Friends');
  });

  it('splits host and instance number from server', () => {
    expect(services[0]).toMatchObject({ host: 's4d.example.com', sysnr: '01' });
  });

  it('resolves router and message server references', () => {
    expect(services[1].router).toBe('/H/router.example.com/S/3299');
    expect(services[2]).toMatchObject({ messageServer: { host: 'ms.example.com', group: 'PUBLIC' } });
    expect(services[2].host).toBeUndefined();
  });

  it('lists included landscapes', () => {
    expect(includes).toEqual(['file:///nonexistent/global/SAPUILandscapeGlobal.xml']);
  });
});

describe('proposeEntries', () => {
  const proposals = proposeEntries(parseLandscape(xml).services, ['ECC']);

  it('proposes https://host:443NN with a unique name', () => {
    expect(proposals[0]).toMatchObject({ name: 'S4D', entry: { url: 'https://s4d.example.com:44301' }, needsUrl: false });
    expect(proposals[3].name).toBe('S4D_2');
  });

  it('marks names already configured', () => {
    expect(proposals[1]).toMatchObject({ name: 'ECC', exists: true });
  });

  it('flags router and message-server entries', () => {
    expect(proposals[1].notes).toContain('saprouter');
    expect(proposals[2]).toMatchObject({ needsUrl: true, entry: {} });
    expect(proposals[2].notes).toContain('messageServer');
  });

  it('lists the same system (host and instance) once', () => {
    const svc = parseLandscape(xml).services;
    const twice = proposeEntries([...svc, { ...svc[0], description: 'copy from another file' }], []);
    expect(twice.filter((p) => p.entry.url === 'https://s4d.example.com:44301')).toHaveLength(1);
  });

  it('never carries a client (the landscape has none)', () => {
    for (const p of proposals) expect(p.entry).not.toHaveProperty('client');
  });
});

describe('landscape files', () => {
  it('Windows uses APPDATA, macOS the SAP GUI for Java file', () => {
    expect(landscapeFiles('win32', { APPDATA: 'C:\\U\\AppData\\Roaming' }, 'C:\\U')).toContain(path.join('C:\\U\\AppData\\Roaming', 'SAP', 'Common', 'SAPUILandscape.xml'));
    expect(landscapeFiles('darwin', {}, '/Users/x')).toContain(path.join('/Users/x', 'Library', 'Preferences', 'SAP', 'SAPGUILandscape.xml'));
  });

  it('readSapLogon follows local includes and skips missing files', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saplogon-'));
    const global = path.join(dir, 'global.xml');
    fs.writeFileSync(global, '<Landscape><Services><Service type="SAPGUI" uuid="g1" name="Global QAS" systemid="QAS" server="qas.example.com:3210"/></Services></Landscape>');
    const local = path.join(dir, 'local.xml');
    fs.writeFileSync(local, xml.replace('file:///nonexistent/global/SAPUILandscapeGlobal.xml', 'file://' + global));
    const res = readSapLogon([local, path.join(dir, 'missing.xml')]);
    expect(res.files).toEqual([local, global]);
    expect(res.services.map((s) => s.systemId)).toContain('QAS');
  });
});
