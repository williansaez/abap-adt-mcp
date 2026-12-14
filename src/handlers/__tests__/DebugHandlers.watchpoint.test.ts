import { DebugHandlers } from '../DebugHandlers';

function client() {
  return {
    debuggerCreateWatchpoint: jest.fn(async () => [{ id: 'WP1', variableName: 'LT_BSEG', active: true, condition: '' }]),
    debuggerChangeWatchpoint: jest.fn(async () => [{ id: 'WP1', active: false }]),
    debuggerDeleteWatchpoint: jest.fn(async () => undefined),
  } as any;
}
const out = (r: any) => JSON.parse(r.content[0].text);

describe('DebugHandlers watchpoints', () => {
  it('lists the three watchpoint tools', () => {
    const names = new DebugHandlers(client()).getTools().map(t => t.name);
    expect(names).toEqual(expect.arrayContaining(['debuggerCreateWatchpoint', 'debuggerChangeWatchpoint', 'debuggerDeleteWatchpoint']));
  });

  it('creates an active watchpoint with uppercase name and empty default condition', async () => {
    const c = client();
    const r = out(await new DebugHandlers(c).handle('debuggerCreateWatchpoint', { variableName: 'lt_bseg' }));
    expect(c.debuggerCreateWatchpoint).toHaveBeenCalledWith('LT_BSEG', '', true);
    expect(r.watchpoints[0].id).toBe('WP1');
    expect(r.watchpoints[0].valuesParent).toBe('@WATCHPOINTS./sap/bc/adt/debugger/watchpoints/WP1');
    expect(r.next).toMatch(/stepContinue/);
  });

  it('passes condition and active through', async () => {
    const c = client();
    await new DebugHandlers(c).handle('debuggerCreateWatchpoint', { variableName: 'LV_X', condition: "LV_X = 'B'", active: false });
    expect(c.debuggerCreateWatchpoint).toHaveBeenCalledWith('LV_X', "LV_X = 'B'", false);
  });

  it('accepts a URI or @WATCHPOINTS. prefix as id for change and delete', async () => {
    const c = client();
    const h = new DebugHandlers(c);
    await h.handle('debuggerChangeWatchpoint', { id: '/sap/bc/adt/debugger/watchpoints/WP%231', active: false });
    expect(c.debuggerChangeWatchpoint).toHaveBeenCalledWith('WP#1', undefined, false);
    const d = out(await h.handle('debuggerDeleteWatchpoint', { id: '@WATCHPOINTS./sap/bc/adt/debugger/watchpoints/WP1' }));
    expect(c.debuggerDeleteWatchpoint).toHaveBeenCalledWith('WP1');
    expect(d.deleted).toBe('WP1');
  });

  it('refuses missing input', async () => {
    const h = new DebugHandlers(client());
    await expect(h.handle('debuggerCreateWatchpoint', {})).rejects.toThrow(/variableName/);
    await expect(h.handle('debuggerDeleteWatchpoint', {})).rejects.toThrow(/id is required/);
  });
});
