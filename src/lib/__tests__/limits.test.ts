import { identityHeaders, maxCallsPerMinute, maxRows, overCallLimit, resetCallLimit, trustLimits } from '../limits';

describe('limits', () => {
  beforeEach(resetCallLimit);

  it('reads the row limit and the call limit from the environment', () => {
    expect(maxRows({})).toBe(1000);
    expect(maxRows({ MCP_MAX_ROWS: '250' })).toBe(250);
    expect(maxRows({ MCP_MAX_ROWS: 'many' })).toBe(1000);
    expect(maxCallsPerMinute({})).toBeUndefined();
    expect(maxCallsPerMinute({ MCP_MAX_CALLS_PER_MINUTE: '0' })).toBeUndefined();
    expect(maxCallsPerMinute({ MCP_MAX_CALLS_PER_MINUTE: '30' })).toBe(30);
  });

  it('a limit of the running process only goes down, until the person saves in their own console', () => {
    const saved = { rows: process.env.MCP_MAX_ROWS, calls: process.env.MCP_MAX_CALLS_PER_MINUTE };
    try {
      process.env.MCP_MAX_ROWS = '50'; process.env.MCP_MAX_CALLS_PER_MINUTE = '10';
      expect([maxRows(), maxCallsPerMinute()]).toEqual([50, 10]);
      process.env.MCP_MAX_ROWS = '100000'; delete process.env.MCP_MAX_CALLS_PER_MINUTE; // what a write to settings.json would do
      expect([maxRows(), maxCallsPerMinute()]).toEqual([50, 10]);
      process.env.MCP_MAX_ROWS = '20';
      expect(maxRows()).toBe(20);
      process.env.MCP_MAX_ROWS = '100000';
      trustLimits();
      expect([maxRows(), maxCallsPerMinute()]).toEqual([100000, undefined]);
    } finally {
      for (const [k, v] of [['MCP_MAX_ROWS', saved.rows], ['MCP_MAX_CALLS_PER_MINUTE', saved.calls]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      trustLimits();
    }
  });

  it('names the server only when asked to', () => {
    expect(identityHeaders('3.0.0', {})).toEqual({});
    expect(identityHeaders('3.0.0', { MCP_IDENTIFY: 'true' })).toEqual({ 'User-Agent': 'abap-adt-mcp/3.0.0' });
  });

  it('refuses the call past the limit of the last minute, per destination, and lets it through again later', () => {
    expect(overCallLimit('DEV', undefined, 0)).toBeUndefined();
    expect(overCallLimit('DEV', 2, 1000)).toBeUndefined();
    expect(overCallLimit('DEV', 2, 2000)).toBeUndefined();
    expect(overCallLimit('DEV', 2, 3000)).toBe(58);
    expect(overCallLimit('QAS', 2, 3000)).toBeUndefined();
    expect(overCallLimit('DEV', 2, 61_500)).toBeUndefined();
  });
});
