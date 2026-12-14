import { LogpointHandlers } from '../LogpointHandlers';

function client() {
  return {
    createLogPointDefinition: jest.fn((d: any) => ({ activityType: 'F', subKey: d.subKey })),
    createLogpoint: jest.fn(async () => '/sap/bc/adt/dlp/logpoints/ABC'),
    mainPrograms: jest.fn(async () => [{ 'adtcore:uri': '/sap/bc/adt/programs/programs/zprog', 'adtcore:type': 'PROG/P', 'adtcore:name': 'ZPROG' }]),
    getLogKeys: jest.fn(async () => [{ value: 'K1', calls: 2, lastCall: 't', generatedAt: 't', links: [] }]),
    getLogPointLogs: jest.fn(async () => ({ fields: [{ name: 'LV_X', kind: 'E', values: [{ value: '42', links: [] }] }] })),
  } as any;
}

describe('LogpointHandlers', () => {
  it('never records every user: defaults to the logged-on user, refuses a placeholder SSO name', async () => {
    const c = client(); c.username = 'dev9';
    await new LogpointHandlers(c).handle('logpointCreate', { objectSourceUrl: '/sap/bc/adt/oo/classes/zcl_x/source/main', line: 1, subKey: 'A' });
    expect(c.createLogpoint.mock.calls[0][0].activation.users).toEqual(['DEV9']);
    const sso = client(); sso.username = 'SSO';
    await expect(new LogpointHandlers(sso).handle('logpointCreate', { objectSourceUrl: '/sap/bc/adt/oo/classes/zcl_x/source/main', line: 1, subKey: 'A' })).rejects.toThrow(/users is required/);
  });

  it('uses the class itself as main program and sets the line and expiry', async () => {
    const c = client();
    const res = await new LogpointHandlers(c).handle('logpointCreate', {
      objectSourceUrl: '/sap/bc/adt/oo/classes/zcl_x/source/main', line: 12, subKey: 'LV_X', users: 'dev1, dev2', activeHours: 2,
    });
    const body = c.createLogpoint.mock.calls[0][0];
    expect(c.mainPrograms).not.toHaveBeenCalled();
    expect(body.location.mainProgram).toEqual({ uri: '/sap/bc/adt/oo/classes/zcl_x', type: 'CLAS/OC', name: 'ZCL_X' });
    expect(body.location.includePosition.uri).toBe('/sap/bc/adt/oo/classes/zcl_x/source/main#start=12,0');
    expect(body.activation.users).toEqual(['DEV1', 'DEV2']);
    const until = Date.parse(body.activation.activeUntil) - Date.now();
    expect(until).toBeGreaterThan(1.9 * 3600_000);
    expect(until).toBeLessThanOrEqual(2 * 3600_000);
    expect(JSON.parse(res.content[0].text).location).toBe('/sap/bc/adt/dlp/logpoints/ABC');
  });

  it('uses an executable program itself as main program, sends state A and no empty include type', async () => {
    const c = client();
    await new LogpointHandlers(c).handle('logpointCreate', { objectSourceUrl: '/sap/bc/adt/programs/programs/zdemo_prog/source/main', line: 30, subKey: 'SY-DBCNT', users: 'dev1' });
    const body = c.createLogpoint.mock.calls[0][0];
    expect(c.mainPrograms).not.toHaveBeenCalled();
    expect(body.location.mainProgram).toEqual({ uri: '/sap/bc/adt/programs/programs/zdemo_prog', type: 'PROG/P', name: 'ZDEMO_PROG' });
    expect(body.location.includePosition).toEqual({ uri: '/sap/bc/adt/programs/programs/zdemo_prog/source/main#start=30,0', name: 'ZDEMO_PROG' });
    expect(body.activation.state).toBe('A');
  });

  it('asks SAP for the main program of a program include', async () => {
    const c = client();
    await new LogpointHandlers(c).handle('logpointCreate', { objectSourceUrl: '/sap/bc/adt/programs/includes/zinc/source/main', line: 3, type: 'StackTrace', users: 'dev1' });
    expect(c.mainPrograms).toHaveBeenCalledWith('/sap/bc/adt/programs/includes/zinc/source/main');
    expect(c.createLogpoint.mock.calls[0][0].location.mainProgram.name).toBe('ZPROG');
  });

  it('refuses a SimpleVariable without subKey and a bad line', async () => {
    const h = new LogpointHandlers(client());
    await expect(h.handle('logpointCreate', { objectSourceUrl: '/x/source/main', line: 3 })).rejects.toThrow(/subKey/);
    await expect(h.handle('logpointCreate', { objectSourceUrl: '/x/source/main', line: 0, subKey: 'A' })).rejects.toThrow(/line/);
  });

  it('collects server logs first, then reads keys and their logged values', async () => {
    const c = client();
    c.getLogServers = jest.fn(async () => ['srv_00']);
    c.getLogKeys = jest.fn(async () => [{ value: 'K1', calls: 2, lastCall: 't', generatedAt: 't', links: [{ rel: 'http://www.sap.com/adt/relations/dlp/logfields', href: '/x' }] }]);
    const res = await new LogpointHandlers(c).handle('logpointLogs', { location: '/sap/bc/adt/dlp/logpoints/ABC' });
    const out = JSON.parse(res.content[0].text);
    expect(c.getLogServers.mock.invocationCallOrder[0]).toBeLessThan(c.getLogKeys.mock.invocationCallOrder[0]);
    expect(out.collectedServers).toEqual(['srv_00']);
    expect(out.entries).toEqual([{ key: 'K1', calls: 2, lastCall: 't', fields: [{ name: 'LV_X', kind: 'E', values: ['42'] }] }]);
  });

  it('returns SimpleVariable keys without a log-fields link, and still reads when collection fails', async () => {
    const c = client();
    c.getLogServers = jest.fn(async () => { throw new Error('no auth'); });
    c.getLogKeys = jest.fn(async () => [{ value: 3, calls: 2, lastCall: 't', generatedAt: 't', links: [] }]);
    const out = JSON.parse((await new LogpointHandlers(c).handle('logpointLogs', { location: 'L' })).content[0].text);
    expect(c.getLogPointLogs).not.toHaveBeenCalled();
    expect(out.entries).toEqual([{ key: 3, calls: 2, lastCall: 't', fields: [] }]);
  });
});
