import { traceParameters, traceConfig } from '../TraceHandlers';

describe('trace argument parsing', () => {
  it('parses parameters JSON text and fills defaults', () => {
    const p = traceParameters('{"description":"job trace","sqlTrace":false}');
    expect(p.description).toBe('job trace');
    expect(p.sqlTrace).toBe(false);
    expect(p.allProceduralUnits).toBe(true);
    expect(p.maxTimeForTracing).toBe(1800);
  });

  it('builds a BATCH/REPORT config from JSON text with user, client and expiry defaults', () => {
    const c = traceConfig('{"parametersId":"/sap/bc/adt/runtime/traces/abaptraces/parameters/X","processType":"batch","objectType":"report"}', { username: 'dev1', client: '100' });
    expect(c).toMatchObject({ processType: 'BATCH', objectType: 'REPORT', traceUser: 'DEV1', traceClient: '100', maximalExecutions: 1, server: '*' });
    const left = Date.parse(c.expires) - Date.now();
    expect(left).toBeGreaterThan(0.9 * 3600_000);
  });

  it('accepts objects and refuses bad input', () => {
    expect(traceConfig({ parametersId: 'P', traceUser: 'x' }, {}).traceUser).toBe('X');
    expect(() => traceConfig('{"processType":"BATCH"}', { username: 'DEV1' })).toThrow(/parametersId/);
    expect(() => traceParameters('not json')).toThrow(/JSON object/);
  });

  it('refuses the SSO placeholder as default trace user', () => {
    expect(() => traceConfig({ parametersId: 'P' }, { username: 'SSO' })).toThrow(/traceUser is required/);
    expect(() => traceConfig({ parametersId: 'P' }, {})).toThrow(/traceUser is required/);
    expect(traceConfig({ parametersId: 'P', traceUser: 'dev2' }, { username: 'SSO' }).traceUser).toBe('DEV2');
  });
});
