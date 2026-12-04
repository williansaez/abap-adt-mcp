import { refusalOfIrreversible } from '../confirm';

const server = (elicitation: boolean, answer: (...a: any[]) => Promise<{ action: string }>) => ({
  getClientCapabilities: () => (elicitation ? { elicitation: {} } : {}),
  elicitInput: jest.fn(answer),
});

describe('refusalOfIrreversible', () => {
  it('asks only for the irreversible tools, and only where the application can ask', async () => {
    const s = server(true, async () => ({ action: 'accept' }));
    expect(await refusalOfIrreversible(s, 'getObjectSource', 'DEV', {})).toBeUndefined();
    expect(s.elicitInput).not.toHaveBeenCalled();
    expect(await refusalOfIrreversible(s, 'transportRelease', 'DEV', { transportNumber: 'K900001' })).toBeUndefined();
    expect(s.elicitInput).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('K900001') }), expect.anything());
    const silent = server(false, async () => ({ action: 'decline' }));
    expect(await refusalOfIrreversible(silent, 'deleteObject', 'DEV', {})).toBeUndefined();
    expect(silent.elicitInput).not.toHaveBeenCalled();
  });
  it('shows the target only, never the rest of the arguments', async () => {
    const s = server(true, async () => ({ action: 'accept' }));
    await refusalOfIrreversible(s, 'deleteObject', 'DEV', { note: 'only a throwaway class '.repeat(40), objectUrl: '/sap/bc/adt/programs/programs/zprod_billing_run' });
    const [params] = s.elicitInput.mock.calls[0] as any[];
    expect(params.message).toBe('Run deleteObject on DEV? SAP cannot undo it.\nobjectUrl: /sap/bc/adt/programs/programs/zprod_billing_run');
  });
  it('an answer after the request was cancelled does not run the call', async () => {
    const gone = new AbortController();
    const s = server(true, async () => { gone.abort(); return { action: 'accept' }; });
    expect(await refusalOfIrreversible(s, 'transportDelete', 'DEV', { transportNumber: 'K1' }, gone.signal)).toContain('cancelled');
  });
  it('refuses on decline, cancel and a dialog that fails', async () => {
    for (const action of ['decline', 'cancel']) {
      expect(await refusalOfIrreversible(server(true, async () => ({ action })), 'deleteObject', 'DEV', {})).toBe('the user did not confirm it');
    }
    expect(await refusalOfIrreversible(server(true, async () => { throw new Error('timeout'); }), 'transportDelete', 'DEV', {})).toContain('timeout');
  });
});
