import { writeObjectSource, isJsonSource } from '../sourceWrite';

describe('writeObjectSource', () => {
  const make = (contentType?: string) => {
    const calls: any[] = [];
    const client = {
      setObjectSource: jest.fn(async () => undefined),
      httpClient: { request: jest.fn(async (url: string, opts: any) => { calls.push([url, opts]); return { body: '{}', headers: contentType ? { 'content-type': contentType } : {} }; }) }
    };
    return { client, calls };
  };

  it('leaves ABAP and XML sources to abap-adt-api', async () => {
    const { client } = make();
    await writeObjectSource(client, '/sap/bc/adt/programs/programs/z/source/main', 'REPORT z.', 'H');
    expect(client.setObjectSource).toHaveBeenCalledWith('/sap/bc/adt/programs/programs/z/source/main', 'REPORT z.', 'H', undefined);
    expect(client.httpClient.request).not.toHaveBeenCalled();
  });

  it('writes a JSON source back with the media type SAP returns on read, lock handle and request', async () => {
    const { client, calls } = make('application/vnd.sap.adt.example.v1+json; charset=utf-8');
    await writeObjectSource(client, '/sap/bc/adt/transportobject/objects/zx/source/main', '\n{ "formatVersion": "1" }', 'H', 'ABCK900001');
    expect(client.setObjectSource).not.toHaveBeenCalled();
    expect(calls[0]).toEqual(['/sap/bc/adt/transportobject/objects/zx/source/main', { headers: { Accept: '*/*' } }]);
    expect(calls[1]).toEqual(['/sap/bc/adt/transportobject/objects/zx/source/main', {
      method: 'PUT', body: '\n{ "formatVersion": "1" }',
      headers: { 'Content-Type': 'application/vnd.sap.adt.example.v1+json; charset=utf-8' },
      qs: { lockHandle: 'H', corrNr: 'ABCK900001' }
    }]);
  });

  it('falls back to application/json when the read names no media type', async () => {
    const { client, calls } = make();
    await writeObjectSource(client, '/x/source/main', '{}', 'H');
    expect(calls[1][1]).toMatchObject({ headers: { 'Content-Type': 'application/json' }, qs: { lockHandle: 'H' } });
  });

  it('recognises JSON objects and arrays only', () => {
    expect([isJsonSource(' {'), isJsonSource('['), isJsonSource('CLASS z'), isJsonSource('<?xml')]).toEqual([true, true, false, false]);
  });
});
