import { TransportHandlers } from '../TransportHandlers';

const URL = '/sap/bc/adt/oo/classes/zcl_demo';
function makeHandler(info: any, created = 'DEVK900123') {
  const client: any = {
    transportInfo: jest.fn(async () => info),
    createTransport: jest.fn(async () => created)
  };
  return { client, handler: new TransportHandlers(client) };
}
const parse = (r: any) => JSON.parse(r.content[0].text);
const tr = (TRKORR: string, AS4DATE: string, AS4TIME = '000000', TRSTATUS = 'D') => ({ TRKORR, TRSTATUS, AS4DATE, AS4TIME, AS4USER: 'DEV', AS4TEXT: 'x', TARSYSTEM: 'QAS', TRFUNCTION: 'K', CLIENT: '100' });

describe('resolveTransport', () => {
  it('uses the transport that already locks the object', async () => {
    const { handler } = makeHandler({ DEVCLASS: 'ZPKG', RECORDING: 'X', DLVUNIT: 'HOME', LOCKS: { HEADER: tr('DEVK900001', '20260101'), TASKS: [tr('DEVK900002', '20260101')] }, TRANSPORTS: [tr('DEVK900050', '20260201')] });
    const res = parse(await handler.handle('resolveTransport', { objSourceUrl: URL }));
    expect(res).toMatchObject({ transport: 'DEVK900001', needsTransport: true, tasks: ['DEVK900002'] });
    expect(res.reason).toMatch(/transport lock/);
  });

  it('returns null for local packages', async () => {
    const { handler } = makeHandler({ DEVCLASS: '$TMP', RECORDING: '', DLVUNIT: 'LOCAL', TRANSPORTS: [] });
    const res = parse(await handler.handle('resolveTransport', { objSourceUrl: URL }));
    expect(res).toMatchObject({ transport: null, needsTransport: false });
  });

  it('picks the newest modifiable candidate and skips released ones', async () => {
    const { handler } = makeHandler({ DEVCLASS: 'ZPKG', RECORDING: 'X', DLVUNIT: 'HOME', TRANSPORTS: [tr('DEVK900010', '20260101'), tr('DEVK900020', '20260301', '120000'), tr('DEVK900030', '20260401', '000000', 'R')] });
    const res = parse(await handler.handle('resolveTransport', { objSourceUrl: URL }));
    expect(res.transport).toBe('DEVK900020');
    expect(res.candidates.map((c: any) => c.transport)).toEqual(['DEVK900020', 'DEVK900010']);
  });

  it('honours preferTransport when it is a modifiable candidate', async () => {
    const { handler } = makeHandler({ DEVCLASS: 'ZPKG', RECORDING: 'X', DLVUNIT: 'HOME', TRANSPORTS: [tr('DEVK900010', '20260101'), tr('DEVK900020', '20260301')] });
    const res = parse(await handler.handle('resolveTransport', { objSourceUrl: URL, preferTransport: 'devk900010' }));
    expect(res.transport).toBe('DEVK900010');
  });

  it('reports needsTransport without creating when nothing is modifiable', async () => {
    const { client, handler } = makeHandler({ DEVCLASS: 'ZPKG', RECORDING: 'X', DLVUNIT: 'HOME', TRANSPORTS: [] });
    const res = parse(await handler.handle('resolveTransport', { objSourceUrl: URL }));
    expect(res).toMatchObject({ transport: null, needsTransport: true });
    expect(res.reason).toMatch(/createIfMissing/);
    expect(client.createTransport).not.toHaveBeenCalled();
  });

  it('creates a transport on request', async () => {
    const { client, handler } = makeHandler({ DEVCLASS: 'ZPKG', RECORDING: 'X', DLVUNIT: 'HOME', TRANSPORTS: [] });
    const res = parse(await handler.handle('resolveTransport', { objSourceUrl: URL, createIfMissing: true, requestText: 'feature X' }));
    expect(client.createTransport).toHaveBeenCalledWith(URL, 'feature X', 'ZPKG', undefined);
    expect(res).toMatchObject({ transport: 'DEVK900123', created: true, needsTransport: true });
  });

  it('surfaces SAP error messages instead of guessing', async () => {
    const { handler } = makeHandler({ DEVCLASS: 'ZPKG', RECORDING: 'X', DLVUNIT: 'HOME', TRANSPORTS: [], MESSAGES: [{ SEVERITY: 'E', TEXT: 'Package ZPKG does not exist' }] });
    await expect(handler.handle('resolveTransport', { objSourceUrl: URL })).rejects.toThrow(/Package ZPKG does not exist/);
  });
});

describe('transportUnifiedDiff targets', () => {
  const resolve = (TransportHandlers as any).resolveDiffTarget as (p: string, t: string, n: string) => any;
  it('maps LIMU class parts onto the class and its include', () => {
    expect(resolve('LIMU', 'CINC', 'ZBP_R_EXAMPLE_HEAD==CCIMP')).toMatchObject({ searchName: 'ZBP_R_EXAMPLE_HEAD', searchType: 'CLAS', include: 'implementations' });
    expect(resolve('LIMU', 'CINC', 'ZCL_A                         CCAU')).toMatchObject({ searchName: 'ZCL_A', include: 'testclasses' });
    expect(resolve('LIMU', 'METH', 'ZCL_A                         GET_DATA')).toMatchObject({ searchName: 'ZCL_A', include: 'main' });
    expect(resolve('LIMU', 'CPUB', 'ZCL_A')).toMatchObject({ searchName: 'ZCL_A', searchType: 'CLAS' });
    expect(resolve('LIMU', 'REPS', 'ZINCLUDE_TOP')).toMatchObject({ searchName: 'ZINCLUDE_TOP' });
    expect(resolve('LIMU', 'FUNC', 'Z_FM')).toMatchObject({ searchName: 'Z_FM', searchType: 'FUGR/FF' });
  });
  it('explains what cannot be diffed', () => {
    expect(resolve('LIMU', 'MESS', 'ZMSG000').skip).toMatch(/messageclass/);
    expect(resolve('R3TR', 'TABL', 'ZTAB').skip).toMatch(/not a source object/);
    expect(resolve('R3TR', 'CLAS', 'ZCL_A')).toMatchObject({ searchName: 'ZCL_A', searchType: 'CLAS' });
    expect(resolve('LIMU', 'CINC', 'ZCL_A==XXXX').skip).toMatch(/not a diffable include/);
  });
});

describe('userTransports and transportDetails on SAP_BASIS 7.40', () => {
  const TREE = `<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm"><tm:workbench tm:category="Workbench"><tm:modifiable tm:status="D">` +
    `<tm:request tm:number="E74K901865" tm:owner="DEVELOPER" tm:desc="Test" tm:status="D"><tm:task tm:number="E74K901866" tm:owner="DEVELOPER" tm:desc="Test" tm:status="D"/></tm:request>` +
    `</tm:modifiable></tm:workbench></tm:root>`;
  function make740() {
    const client: any = {
      // What abap-adt-api returns for that tree: nothing.
      userTransports: jest.fn(async () => ({ workbench: [], customizing: [] })),
      transportDetails: jest.fn(async () => ({ links: [], objects: [], tasks: [] })),
      httpClient: { request: jest.fn(async () => ({ body: TREE, status: 200, headers: {} })) }
    };
    return { client, handler: new TransportHandlers(client) };
  }

  it('lists the requests from the tree without tm:target', async () => {
    const { client, handler } = make740();
    const text = JSON.stringify(parse(await handler.handle('userTransports', { user: 'DEVELOPER' })));
    expect(text).toContain('E74K901865');
    expect(client.httpClient.request).toHaveBeenCalledWith('/sap/bc/adt/cts/transportrequests', { qs: { user: 'DEVELOPER', targets: true } });
  });

  it('finds the request in the tree, and says so when it is not the user\'s', async () => {
    const { handler } = make740();
    expect(parse(await handler.handle('transportDetails', { transportNumber: 'E74K901865' })).details).toMatchObject({ 'tm:number': 'E74K901865', tasks: [{ 'tm:number': 'E74K901866' }] });
    await expect(handler.handle('transportDetails', { transportNumber: 'E74K000001' })).rejects.toThrow(/not among the requests of the logged-on user/);
  });

  it('keeps the library answer on newer releases', async () => {
    const client: any = { transportDetails: jest.fn(async () => ({ 'tm:number': 'DEVK900001', links: [], objects: [], tasks: [] })), httpClient: { request: jest.fn() } };
    const handler = new TransportHandlers(client);
    expect(parse(await handler.handle('transportDetails', { transportNumber: 'DEVK900001' })).details['tm:number']).toBe('DEVK900001');
    expect(client.httpClient.request).not.toHaveBeenCalled();
  });
});

describe('createTransport on /cts/transportrequests (issue #107)', () => {
  const CREATED = '<?xml version="1.0" encoding="UTF-8"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:useraction="newrequest"><tm:request tm:number="ABCK903959" tm:desc="x" tm:type="K" tm:target="/ABC_ATO/"/></tm:root>';
  function make(opts: { classicFails?: boolean; info?: any; username?: string; newFails?: boolean; sysinfo?: string; cloud?: boolean } = {}) {
    const client: any = {
      username: opts.username ?? 'SSO',
      transportInfo: jest.fn(async () => opts.info ?? { DEVCLASS: 'ZPKG', TARSYSTEM: '/ABC_ATO/', RECORDING: 'X', DLVUNIT: 'HOME', TRANSPORTS: [] }),
      createTransport: jest.fn(async () => { if (opts.classicFails) throw new Error('No project found'); return 'DEVK900123'; }),
      httpClient: { request: jest.fn(async (url: string) => {
        if (url.endsWith('/systeminformation')) { if (opts.sysinfo === undefined) throw new Error('no sysinfo'); return { body: opts.sysinfo, headers: {} }; }
        if (opts.newFails) throw new Error('boom');
        return { body: CREATED, headers: {} };
      }) }
    };
    return { client, handler: new TransportHandlers(client, opts.cloud) };
  }
  const onPrem = { DEVCLASS: 'ZPKG', TARSYSTEM: 'QAS', RECORDING: 'X', DLVUNIT: 'HOME', TRANSPORTS: [] };

  it('keeps the classic path for a plain target system (on-premise)', async () => {
    const { client, handler } = make({ info: onPrem });
    const res = parse(await handler.handle('createTransport', { objSourceUrl: URL, REQUEST_TEXT: 't', DEVCLASS: 'ZPKG' }));
    expect(res.transportNumber).toBe('DEVK900123');
    expect(client.httpClient.request).not.toHaveBeenCalled();
  });

  it('goes straight to /cts/transportrequests for a target group, never touching the classic path', async () => {
    const { client, handler } = make({ username: 'cb0000000001' });
    const res = parse(await handler.handle('createTransport', { objSourceUrl: URL, REQUEST_TEXT: 'alteração <x>', DEVCLASS: 'ZPKG' }));
    expect(res.transportNumber).toBe('ABCK903959');
    expect(client.createTransport).not.toHaveBeenCalled();
    expect(client.httpClient.request.mock.calls.map((c: any[]) => c[0])).toEqual(['/sap/bc/adt/cts/transportrequests']);
    const [, opts] = client.httpClient.request.mock.calls[0];
    expect(opts).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'text/plain' } });
    expect(opts.body).toBe('<?xml version="1.0" encoding="ASCII"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:useraction="newrequest"><tm:request tm:desc="altera&#231;&#227;o &lt;x&gt;" tm:type="K" tm:target="/ABC_ATO/" tm:cts_project=""><tm:task tm:owner="CB0000000001"/></tm:request></tm:root>');
  });

  it('takes the target from the package requests when transportInfo has none of its own', async () => {
    const { client, handler } = make({ info: { DEVCLASS: 'ZPKG', RECORDING: 'X', DLVUNIT: 'HOME', TRANSPORTS: [{ ...tr('ABCK903279', '20260402'), TARSYSTEM: '/ABC_ATO/' }] } });
    const res = parse(await handler.handle('resolveTransport', { objSourceUrl: URL, createIfMissing: true, requestText: 'r' }));
    expect(res.transport).toBe('ABCK903279');
    const created = parse(await handler.handle('createTransport', { objSourceUrl: URL, REQUEST_TEXT: 't', DEVCLASS: 'ZPKG' }));
    expect(created.transportNumber).toBe('ABCK903959');
    expect(client.httpClient.request.mock.calls.find((c: any[]) => c[0] === '/sap/bc/adt/cts/transportrequests')[1].body).toContain('tm:target="/ABC_ATO/"');
    expect(client.createTransport).not.toHaveBeenCalled();
  });

  it('asks systeminformation for the owner of an SSO session and serves resolveTransport createIfMissing', async () => {
    const { client, handler } = make({ sysinfo: '{"systemID":"ABC","userName":"cb0000000001","client":"080"}' });
    const res = parse(await handler.handle('resolveTransport', { objSourceUrl: URL, createIfMissing: true, requestText: 'r' }));
    expect(res).toMatchObject({ transport: 'ABCK903959', created: true });
    expect(client.transportInfo).toHaveBeenCalledTimes(1);
    const post = client.httpClient.request.mock.calls.find((c: any[]) => c[0] === '/sap/bc/adt/cts/transportrequests');
    expect(post[1].body).toContain('<tm:task tm:owner="CB0000000001"/>');
  });

  const noTarget = { DEVCLASS: 'ZPKG', RECORDING: 'X', DLVUNIT: 'ZCUSTOM', NAMESPACE: '/0CUST/', CTS_PROJECTS: '', TRANSPORTS: [] };
  const postOf = (client: any) => client.httpClient.request.mock.calls.find((c: any[]) => c[0] === '/sap/bc/adt/cts/transportrequests');

  it('defaults a cloud package without requests to the /<SID>_ATO/ target group', async () => {
    const { client, handler } = make({ cloud: true, info: noTarget, sysinfo: '{"systemID":"ABC","userName":"CB0000000001"}' });
    const res = parse(await handler.handle('createTransport', { objSourceUrl: URL, REQUEST_TEXT: 't', DEVCLASS: 'ZPKG' }));
    expect(res.transportNumber).toBe('ABCK903959');
    expect(client.createTransport).not.toHaveBeenCalled();
    expect(postOf(client)[1].body).toContain('tm:target="/ABC_ATO/"');
    expect(postOf(client)[1].body).toContain('<tm:task tm:owner="CB0000000001"/>');
  });

  it('keeps the classic path for a package without target outside the cloud, or when the cloud system ID is unknown', async () => {
    for (const opts of [{ info: noTarget, sysinfo: '{"systemID":"ABC"}' }, { cloud: true, info: noTarget }]) {
      const { client, handler } = make(opts);
      expect(parse(await handler.handle('createTransport', { objSourceUrl: URL, REQUEST_TEXT: 't', DEVCLASS: 'ZPKG' })).transportNumber).toBe('DEVK900123');
      expect(postOf(client)).toBeUndefined();
    }
  });

  it('uses an explicit target as given, even on-premise', async () => {
    const { client, handler } = make({ info: onPrem });
    await handler.handle('createTransport', { objSourceUrl: URL, REQUEST_TEXT: 't', DEVCLASS: 'ZPKG', target: '/ABC_ATO/' });
    expect(client.createTransport).not.toHaveBeenCalled();
    expect(postOf(client)[1].body).toContain('tm:target="/ABC_ATO/"');
  });

  it('creates the request without a task when the logon user is unknown', async () => {
    const { client, handler } = make();
    await handler.handle('createTransport', { objSourceUrl: URL, REQUEST_TEXT: 't', DEVCLASS: 'ZPKG' });
    const post = client.httpClient.request.mock.calls.find((c: any[]) => c[0] === '/sap/bc/adt/cts/transportrequests');
    expect(post[1].body).not.toContain('tm:task');
  });

  it('retries a failed classic call on /cts/transportrequests, and reports the original error when both fail or no target is known', async () => {
    const retry = make({ classicFails: true, info: onPrem });
    expect(parse(await retry.handler.handle('createTransport', { objSourceUrl: URL, REQUEST_TEXT: 't', DEVCLASS: 'ZPKG' })).transportNumber).toBe('ABCK903959');
    const noTarget = make({ classicFails: true, info: { ...onPrem, TARSYSTEM: '' } });
    await expect(noTarget.handler.handle('createTransport', { objSourceUrl: URL, REQUEST_TEXT: 't', DEVCLASS: 'ZPKG' })).rejects.toThrow(/No project found/);
    expect(noTarget.client.httpClient.request).not.toHaveBeenCalled();
    const both = make({ classicFails: true, newFails: true, info: onPrem });
    await expect(both.handler.handle('createTransport', { objSourceUrl: URL, REQUEST_TEXT: 't', DEVCLASS: 'ZPKG' })).rejects.toThrow(/No project found.*transportrequests also failed: boom/);
  });

  it('reads the number from Location when the body has none', () => {
    const { parseNewRequestNumber } = require('../../lib/transportRequest');
    expect(parseNewRequestNumber('', '/sap/bc/adt/vit/wb/object_type/%20%20%20%20rq/object_name/ABCK903959')).toBe('ABCK903959');
    expect(parseNewRequestNumber('', '/x/y')).toBe('');
  });
});

describe('transportRemoveObjects and transportSortAndCompress', () => {
  const obj = (pgmid: string, type: string, name: string, position: number) => ({ 'tm:pgmid': pgmid, 'tm:type': type, 'tm:name': name, 'tm:position': position });
  // Request with one entry of its own and two tasks; the second read is what SAP lists after the PUTs.
  function make(after: (o: any) => boolean, failName?: string) {
    const tree = () => ({
      'tm:number': 'ABCK900001', objects: [obj('CORR', 'MERG', 'ABCK900002 COMMENT', 1)],
      tasks: [
        { 'tm:number': 'ABCK900002', objects: [obj('R3TR', 'TABL', 'ZTAB_A', 1), obj('R3TR', 'TABL', 'ZOTHER_PKG_TAB', 2), obj('R3TR', 'DOMA', 'ZDOM', 3)] },
        { 'tm:number': 'ABCK900003', objects: [obj('R3TR', 'DTEL', 'ZDTEL', 1)] }
      ]
    });
    let reads = 0;
    const client: any = {
      transportDetails: jest.fn(async () => {
        const t: any = tree();
        if (reads++ > 0) { t.objects = t.objects.filter((o: any) => !after(o)); for (const k of t.tasks) k.objects = k.objects.filter((o: any) => !after(o)); }
        return t;
      }),
      httpClient: { request: jest.fn(async (_url: string, opts: any) => {
        if (failName && String(opts?.body).includes(failName)) throw new Error('Object entry exists more than once; sort and compress first');
        return { body: '', headers: {} };
      }) }
    };
    return { client, handler: new TransportHandlers(client) };
  }
  const puts = (client: any) => client.httpClient.request.mock.calls.filter((c: any[]) => c[1]?.method === 'PUT');

  it('removes named entries from whichever task holds them, by position, and confirms from a re-read', async () => {
    const { client, handler } = make(o => ['ZTAB_A', 'ZOTHER_PKG_TAB'].includes(o['tm:name']));
    const res = parse(await handler.handle('transportRemoveObjects', { transportNumber: 'abck900001', objects: [{ type: 'TABL', name: 'ZOTHER_PKG_TAB' }, { type: 'tabl', name: 'ztab_a' }, { type: 'TABL', name: 'ZMISSING' }] }));
    expect(res.status).toBe('success');
    expect(res.removed.map((r: any) => r.name).sort()).toEqual(['ZOTHER_PKG_TAB', 'ZTAB_A']);
    expect(res.notFound).toEqual([{ type: 'TABL', name: 'ZMISSING' }]);
    const calls = puts(client);
    expect(calls.map((c: any[]) => c[0])).toEqual(['/sap/bc/adt/cts/transportrequests/ABCK900002', '/sap/bc/adt/cts/transportrequests/ABCK900002']);
    // Highest position first, so the next position is still valid.
    expect(calls[0][1].body).toContain('tm:name="ZOTHER_PKG_TAB" tm:position="2"');
    expect(calls[1][1].body).toBe('<?xml version="1.0" encoding="ASCII"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="ABCK900002" tm:useraction="removeobject"><tm:request><tm:abap_object tm:pgmid="R3TR" tm:type="TABL" tm:name="ZTAB_A" tm:position="1"/></tm:request></tm:root>');
    expect(calls[0][1].headers).toMatchObject({ 'Content-Type': 'text/plain' });
  });

  it('all=true covers the request and every task; an entry SAP keeps is reported, with the sort-and-compress hint', async () => {
    const { client, handler } = make(o => o['tm:name'] !== 'ZDOM', 'ZDOM');
    const res = parse(await handler.handle('transportRemoveObjects', { transportNumber: 'ABCK900001', all: true }));
    expect(puts(client)).toHaveLength(4);
    expect(puts(client).some((c: any[]) => c[1].body.includes('CORR'))).toBe(false);
    expect(res.status).toBe('partial');
    expect(res.stillInRequest).toEqual([{ task: 'ABCK900002', pgmid: 'R3TR', type: 'DOMA', name: 'ZDOM' }]);
    expect(res.failed[0]).toMatchObject({ name: 'ZDOM' });
    expect(res.hint).toMatch(/transportSortAndCompress/);
  });

  it('names the request SAP created but left locked when creation fails half way', async () => {
    const client: any = {
      username: 'SSO',
      transportInfo: jest.fn(async () => ({ DEVCLASS: 'ZPKG', TARSYSTEM: '/ABC_ATO/', RECORDING: 'X', TRANSPORTS: [] })),
      httpClient: { request: jest.fn(async (url: string) => {
        if (url.endsWith('/systeminformation')) throw new Error('no sysinfo');
        throw new Error('Internal error: Request ABCK900045 is locked; action canceled');
      }) }
    };
    await expect(new TransportHandlers(client).handle('createTransport', { objSourceUrl: '/sap/bc/adt/packages/zpkg', REQUEST_TEXT: 't', DEVCLASS: 'ZPKG' }))
      .rejects.toThrow(/request ABCK900045 was created .* dropSession .* transportDelete/);
  });

  it('refuses a call that names nothing to remove', async () => {
    const { handler } = make(() => false);
    await expect(handler.handle('transportRemoveObjects', { transportNumber: 'ABCK900001' })).rejects.toThrow(/objects .* or all=true/);
  });

  it('sort and compress posts to the task without a body', async () => {
    const { client, handler } = make(() => false);
    await handler.handle('transportSortAndCompress', { transportNumber: 'abck900002' });
    expect(client.httpClient.request).toHaveBeenCalledWith('/sap/bc/adt/cts/transportrequests/ABCK900002/sortandcompress', { method: 'POST', headers: { Accept: 'application/vnd.sap.adt.transportorganizer.v1+xml' } });
  });
});

describe('transportAddObjects', () => {
  const obj = (type: string, name: string, position: number) => ({ 'tm:pgmid': 'R3TR', 'tm:type': type, 'tm:name': name, 'tm:position': position });
  // Request ABCK900001 with one task; added entries show up in the task on the next read.
  function make(opts: { unclassified?: boolean; silentlyIgnore?: string; refuse?: string } = {}) {
    const list: any[] = [obj('TABL', 'ZOLD', 1)];
    let classified = !opts.unclassified;
    const client: any = {
      transportDetails: jest.fn(async () => ({ 'tm:number': 'ABCK900001', objects: [], tasks: [{ 'tm:number': 'ABCK900002', objects: [...list] }] })),
      httpClient: { request: jest.fn(async (_url: string, o: any) => {
        const body = String(o?.body || '');
        if (body.includes('changetasktype')) { classified = true; return { body: '' }; }
        if (body.includes('addobject')) {
          if (!classified) throw new Error('Changes to objects are only allowed in correction/repair (TK127)');
          const [, type, name] = /tm:type="([^"]+)" tm:name="([^"]+)"/.exec(body)!;
          if (name === opts.refuse) throw new Error(`Object ${name} is locked in another request`);
          if (name !== opts.silentlyIgnore) list.push(obj(type, name, list.length + 1));
        }
        return { body: '' };
      }) }
    };
    return { client, handler: new TransportHandlers(client) };
  }
  const bodies = (client: any) => client.httpClient.request.mock.calls.map((c: any[]) => c[1]?.body);

  it('adds entries to the first task, skips listed ones and confirms from a re-read', async () => {
    const { client, handler } = make({ silentlyIgnore: 'ZGHOST' });
    const res = parse(await handler.handle('transportAddObjects', { transportNumber: 'abck900001', objects: [{ type: 'tabl', name: 'ztab_a' }, { type: 'TABL', name: 'ZOLD' }, { type: 'DOMA', name: 'ZGHOST' }] }));
    expect(res).toMatchObject({ status: 'partial', task: 'ABCK900002', taskTypeChanged: false });
    expect(res.added).toEqual([{ pgmid: 'R3TR', type: 'TABL', name: 'ZTAB_A' }]);
    expect(res.alreadyInRequest).toEqual([{ pgmid: 'R3TR', type: 'TABL', name: 'ZOLD' }]);
    expect(res.notAdded).toEqual([{ pgmid: 'R3TR', type: 'DOMA', name: 'ZGHOST' }]);
    expect(client.httpClient.request).toHaveBeenCalledWith('/sap/bc/adt/cts/transportrequests/ABCK900002', {
      method: 'PUT',
      body: '<?xml version="1.0" encoding="ASCII"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="ABCK900002" tm:useraction="addobject"><tm:request><tm:abap_object tm:pgmid="R3TR" tm:type="TABL" tm:name="ZTAB_A"/></tm:request></tm:root>',
      headers: { 'Content-Type': 'text/plain', Accept: 'application/vnd.sap.adt.transportorganizer.v1+xml' }
    });
  });

  it('classifies an Unclassified task once, then adds; a refused entry is reported', async () => {
    const { client, handler } = make({ unclassified: true, refuse: 'ZLOCKED' });
    const res = parse(await handler.handle('transportAddObjects', { transportNumber: 'ABCK900001', objects: [{ type: 'TABL', name: 'ZA' }, { type: 'TABL', name: 'ZLOCKED' }, { type: 'TABL', name: 'ZB' }] }));
    expect(res.taskTypeChanged).toBe(true);
    expect(res.added.map((o: any) => o.name)).toEqual(['ZA', 'ZB']);
    expect(res.failed).toEqual([expect.objectContaining({ name: 'ZLOCKED', error: expect.stringMatching(/locked/) })]);
    const changes = bodies(client).filter((b: string) => b?.includes('changetasktype'));
    expect(changes).toEqual(['<?xml version="1.0" encoding="ASCII"?><tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="ABCK900002" tm:useraction="changetasktype"><tm:task tm:number="ABCK900002" tm:type="S"/></tm:root>']);
  });

  it('refuses a call without objects', async () => {
    const { handler } = make();
    await expect(handler.handle('transportAddObjects', { transportNumber: 'ABCK900001', objects: [] })).rejects.toThrow(/type and name/);
  });
});
