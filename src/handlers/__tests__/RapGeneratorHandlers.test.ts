import { session_types } from 'abap-adt-api';
import { recordLock, clearLedger } from '../../lib/lockLedger';
import { RapGeneratorHandlers, orderBySchema, parseGeneratorFeed, linkKey, parseValidation, parsePreview } from '../RapGeneratorHandlers';

const ROOT = '/sap/bc/adt/rap/generators/ui';
const CT = 'application/vnd.sap.adt.serverdriven.content.v1+json; framework=generators.v1';
const entry = (id: string, links: string) => `<atom:entry><atom:id>${id}</atom:id><atom:title>${id} title</atom:title>${links}</atom:entry>`;
const link = (rel: string, href: string, type?: string) =>
  `<atom:link href="${href}" rel="http://www.sap.com/adt/relations/repository/generator${rel}"${type ? ` type="${type}"` : ''}/>`;
const smbcLinks = [
  link('', `${ROOT}/smbc?referencedObject=x&amp;corrNr=`, 'application/vnd.sap.adt.repository.generator.v1+json'),
  link('/content', `${ROOT}/smbc/content`, CT),
  link('/schema', `${ROOT}/smbc/schema`, 'application/vnd.sap.adt.serverdriven.schema.v1+json'),
  link('/validation', `${ROOT}/smbc/validation`, 'application/vnd.sap.adt.validationMessages.v1+xml'),
  link('/preview', `${ROOT}/smbc/preview`, 'application/vnd.sap.adt.massoperation.v1+xml'),
].join('');
const FEED = `<?xml version="1.0"?><atom:feed xmlns:atom="http://www.w3.org/2005/Atom">${
  entry('smbc', smbcLinks)}${entry('ui-service', link('/content', `${ROOT}/ui-service/content`, CT))}</atom:feed>`;
const TABLE = '/sap/bc/adt/ddic/tables/zparams';
const CONTENT = '{"metadata":{"package":"ZPKG"},"general":{"referencedObjectName":"ZPARAMS"}}';
const parse = (r: any) => JSON.parse(r.content[0].text).result;

const SCHEMA = JSON.stringify({ type: 'object', properties: { metadata: { type: 'object' }, general: { type: 'object' } } });

function make(feed: string | Error = FEED, answer = '{}') {
  const request = jest.fn(async (path: string, _opts?: any) => {
    if (path === '/sap/bc/adt/repository/generators') {
      if (feed instanceof Error) throw feed;
      return { status: 200, body: feed, headers: {} };
    }
    if (path.endsWith('/schema')) return { status: 200, body: SCHEMA, headers: {} };
    return { status: 200, body: answer, headers: {} };
  });
  const client: any = { httpClient: { request }, rapGenGetContent: jest.fn(async () => ({ legacy: true })) };
  return { request, client, handler: new RapGeneratorHandlers(client) };
}

describe('generator feed parsing', () => {
  it('maps link rels to endpoint keys', () => {
    expect(linkKey('http://www.sap.com/adt/relations/repository/generator')).toBe('generator');
    expect(linkKey('http://www.sap.com/adt/relations/repository/generator/preview')).toBe('preview');
    expect(linkKey('http://www.sap.com/adt/relations/other')).toBeUndefined();
  });

  it('reads ids, titles and typed links', () => {
    const [smbc, ui] = parseGeneratorFeed(FEED);
    expect(smbc.id).toBe('smbc');
    expect(smbc.title).toBe('smbc title');
    expect(Object.keys(smbc.links).sort()).toEqual(['content', 'generator', 'preview', 'schema', 'validation']);
    expect(smbc.links.generator.href).toBe(`${ROOT}/smbc?referencedObject=x&corrNr=`);
    expect(smbc.links.content.type).toBe(CT);
    expect(ui.id).toBe('ui-service');
    expect(parseGeneratorFeed('<entry><id>x</id><title>a &amp;lt; b</title></entry>')[0].title).toBe('a &lt; b');
  });

  it('reads both validation formats and keeps unknown preview bodies', () => {
    expect(parseValidation('{"validationMessages":[{"severity":"error","shorttext":"x"}]}').validationMessages[0].severity).toBe('error');
    expect(parseValidation('<DATA><SEVERITY>OK</SEVERITY><SHORT_TEXT>fine</SHORT_TEXT></DATA>')).toMatchObject({ severity: 'ok', shortText: 'fine' });
    expect(parseValidation('<a:m severity="Error" shortText="bad &amp;lt; key"/>')).toEqual({ severity: 'error', messages: [{ severity: 'error', shortText: 'bad &lt; key', longText: undefined }] });
    expect(parsePreview('<a:objectReferences><a:objectReference a:uri="/u" a:type="DDLS/DF" a:name="ZI_X" a:description="CREATE"/></a:objectReferences>').objects)
      .toEqual([{ uri: '/u', type: 'DDLS/DF', name: 'ZI_X', operation: 'CREATE' }]);
    const tree = '<m:group><m:object><a:objectReference a:uri="/b" a:type="SRVB/SVB" a:name="ZUI_X_O4"/><m:property key="Operation">CREATE</m:property></m:object>'
      + '<m:object><a:objectReference a:uri="/d" a:type="DDLS/DF" a:name="ZI_X"/><m:property key="Operation">UPDATE</m:property></m:object></m:group>';
    const p = parsePreview(tree);
    expect(p.objects.map((o: any) => `${o.name}:${o.operation}`)).toEqual(['ZUI_X_O4:CREATE', 'ZI_X:UPDATE']);
    expect(p.warning).toMatch(/Not every object is new: DDLS\/DF ZI_X \(UPDATE\)/);
    expect(parsePreview('<group/>')).toEqual({ objects: [], raw: '<group/>' });
    const nested = '<m:group><a:objectReference a:uri="/c" a:type="DDLS/DF" a:name="ZC_X"><m:property name="Operation">CREATE</m:property></a:objectReference><a:objectReference a:uri="/i" a:type="DDLS/DF" a:name="ZI_X"/></m:group>';
    expect(parsePreview(nested).objects.map((o: any) => o.name)).toEqual(['ZC_X', 'ZI_X']);
  });
});

describe('RapGeneratorHandlers over the feed', () => {
  it('lists generators for a table', async () => {
    const { handler, request } = make();
    const res = parse(await handler.handle('rapGenList', { refObjectUri: TABLE, all: true }));
    expect(res.map((g: any) => g.id)).toEqual(['smbc', 'ui-service']);
    expect(res[0].endpoints).toContain('preview');
    expect(request.mock.calls[0][1].qs).toEqual({ referencedObject: TABLE, fetchAllGenerators: 'true' });
  });

  it('reads the content proposal from the feed link with its media type', async () => {
    const { handler, request } = make(FEED, CONTENT);
    const res = parse(await handler.handle('rapGenGetContent', { genId: 'smbc', refObjectUri: TABLE, packageName: 'ZPKG' }));
    expect(res.metadata.package).toBe('ZPKG');
    const [path, opts] = request.mock.calls[1];
    expect(path).toBe(`${ROOT}/smbc/content`);
    expect(opts).toMatchObject({ method: 'GET', qs: { referencedObject: TABLE, package: 'ZPKG' } });
    // the full link type, parameters included, as Eclipse sends it
    expect(opts.headers.Accept).toBe(CT);
  });

  it('previews with a POST of the content, key order kept', async () => {
    const { handler, request } = make(FEED, '<objectReferences><objectReference uri="/u" type="BDEF/BDO" name="ZR_X" description="CREATE"/></objectReferences>');
    const res = parse(await handler.handle('rapGenPreview', { genId: 'smbc', refObjectUri: TABLE, content: CONTENT }));
    expect(res.objects[0].name).toBe('ZR_X');
    expect(request.mock.calls[1][0]).toBe(`${ROOT}/smbc/schema`);
    const [path, opts] = request.mock.calls[2];
    expect(path).toBe(`${ROOT}/smbc/preview`);
    expect(opts.method).toBe('POST');
    expect(opts.body).toBe('{"metadata":{"package":"ZPKG","masterLanguage":"EN"},"general":{"referencedObjectName":"ZPARAMS"}}');
    expect(opts.headers['Content-Type']).toBe(CT);
  });

  it('validates content against the package from the content metadata', async () => {
    const { handler, request } = make(FEED, '{"validationMessages":[]}');
    await handler.handle('rapGenValidateContent', { genId: 'smbc', refObjectUri: TABLE, content: CONTENT });
    expect(request.mock.calls[2][0]).toBe(`${ROOT}/smbc/validation`);
    // as Eclipse: the content carries the package, the query only the reference object
    expect(request.mock.calls[2][1].qs).toEqual({ referencedObject: TABLE });
    expect(request.mock.calls[2][1].headers.Accept).toBe('application/vnd.sap.adt.validationMessages.v1+xml, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.StatusMessage');
  });

  it('runs at the generator root, without SAP query, always sending corrNr', async () => {
    const { handler, request } = make();
    await handler.handle('rapGenGenerate', { genId: 'smbc', refObjectUri: TABLE, transport: '', content: CONTENT });
    expect(request.mock.calls[2][0]).toBe(`${ROOT}/smbc/validation`);
    expect(request.mock.calls[3][0]).toBe(`${ROOT}/smbc/preview`);
    expect(request.mock.calls[4][0]).toBe(`${ROOT}/smbc`);
    expect(request.mock.calls[4][1].qs).toEqual({ referencedObject: TABLE, corrNr: '' });
  });

  it('puts the target package first in a proposal without metadata (smbc) before running', async () => {
    const { handler, request } = make();
    const proposal = '{"businessConfManagement":{"maintenanceObjectId":"ZMO"},"businessService":{"serviceBindingName":"ZUI_X_O4"}}';
    await handler.handle('rapGenGenerate', { genId: 'smbc', refObjectUri: TABLE, transport: 'TR1', packageName: 'ZPKG', content: proposal });
    expect(request.mock.calls[4][0]).toBe(`${ROOT}/smbc`);
    expect(Object.keys(JSON.parse(request.mock.calls[4][1].body))).toEqual(['metadata', 'businessConfManagement', 'businessService']);
    expect(JSON.parse(request.mock.calls[4][1].body).metadata).toEqual({ package: 'ZPKG', masterLanguage: 'EN' });
  });

  it('does not run while validation reports an error', async () => {
    const VAL = '<v:validationMessages xmlns:v="x"><v:validationMessage severity="ERROR" shortText="Field NAME: use domain"/></v:validationMessages>';
    const request = jest.fn(async (path: string, _o?: any) => ({ status: 200, headers: {}, body: path === '/sap/bc/adt/repository/generators' ? FEED : VAL }));
    const handler = new RapGeneratorHandlers({ httpClient: { request } } as any);
    await expect(handler.handle('rapGenGenerate', { genId: 'smbc', refObjectUri: TABLE, transport: 'TR1', packageName: 'ZPKG', content: '{"a":1}' }))
      .rejects.toThrow(/validation failed, nothing generated.*use domain/);
    expect(request.mock.calls.map(c => c[0])).toEqual(['/sap/bc/adt/repository/generators', `${ROOT}/smbc/schema`, `${ROOT}/smbc/validation`]);
  });

  it('sends generator requests stateless, as Eclipse does, and restores the session mode', async () => {
    const seen: any[] = [];
    const client: any = { stateful: session_types.stateful };
    client.httpClient = { request: jest.fn(async (path: string) => { seen.push(client.stateful); return { status: 200, headers: {}, body: path === '/sap/bc/adt/repository/generators' ? FEED : CONTENT }; }) };
    await new RapGeneratorHandlers(client).handle('rapGenGetContent', { genId: 'smbc', refObjectUri: TABLE, packageName: 'ZPKG' });
    expect(seen).toEqual([session_types.stateless, session_types.stateless]);
    expect(client.stateful).toBe(session_types.stateful);
  });

  it('refuses while explicit locks are held, since a stateless request would end their session', async () => {
    const { handler, client, request } = make();
    recordLock(client, '/sap/bc/adt/oo/classes/zcl_x', 'LH');
    try {
      await expect(handler.handle('rapGenList', { refObjectUri: TABLE })).rejects.toThrow(/Release the explicit locks first.*zcl_x/);
      expect(request).not.toHaveBeenCalled();
    } finally { clearLedger(client); }
  });

  it('orders the input by the generator schema and fills missing arrays, as Eclipse sends it', () => {
    const schema = { properties: {
      metadata: { type: 'object' }, options: { type: 'object' }, businessService: { type: 'object' },
      businessObject: { type: 'object', properties: { dataModel: { type: 'object', properties: {
        singleton: { type: 'object' }, tables: { type: 'array', items: { properties: { name: {}, entityName: {} } } }, textTables: { type: 'array' }, basisTableName: { type: 'string' } } },
        behaviorImplementation: { type: 'object' } } } } };
    const input = { metadata: { package: 'P' }, businessObject: { behaviorImplementation: { c: 1 }, dataModel: { basisTableName: 'T', tables: [{ entityName: 'E', name: 'T' }], singleton: {} } }, businessService: {}, options: {}, extra: 1 };
    const out = orderBySchema(input, schema);
    expect(JSON.stringify(out)).toBe('{"metadata":{"package":"P"},"options":{},"businessService":{},"businessObject":{"dataModel":{"singleton":{},"tables":[{"name":"T","entityName":"E"}],"textTables":[],"basisTableName":"T"},"behaviorImplementation":{"c":1}},"extra":1}');
  });

  it('plans with the preview, refuses when an object is not new, and returns the plan with the answer', async () => {
    let extra = '';
    const tree = (op: string) => `<m:group><m:object><a:objectReference a:uri="/t" a:type="SMBC/TYP" a:name="ZMO"/><m:property key="Operation">CREATE</m:property></m:object><m:object><a:objectReference a:uri="/d" a:type="DDLS/DF" a:name="ZI_X"/><m:property key="Operation">${op}</m:property></m:object>${extra}</m:group>`;
    const run = async (op: string) => {
      const request = jest.fn(async (path: string, _o?: any) => ({ status: 200, headers: {}, body:
        path === '/sap/bc/adt/repository/generators' ? FEED : path.endsWith('/preview') ? tree(op) : path === `${ROOT}/smbc` ? '<a:objectReference a:uri="/t" a:type="SMBC/TYP" a:name="ZMO"/>' : '{}' }));
      const handler = new RapGeneratorHandlers({ httpClient: { request } } as any);
      return { request, result: handler.handle('rapGenGenerate', { genId: 'smbc', refObjectUri: TABLE, transport: 'TR1', packageName: 'ZPKG', content: '{"a":1}' }) };
    };
    const blocked = await run('UPDATE');
    await expect(blocked.result).rejects.toThrow(/Not every object is new: DDLS\/DF ZI_X \(UPDATE\)/);
    expect(blocked.request.mock.calls.map(c => c[0])).not.toContain(`${ROOT}/smbc`);
    const ok = await run('CREATE');
    const res = parse(await ok.result);
    expect(res.planned.map((o: any) => o.name)).toEqual(['ZMO', 'ZI_X']);
    expect(res.answer.map((o: any) => o.name)).toEqual(['ZMO']);
    expect(res.nextStep).toBeUndefined();
    extra = '<m:object><a:objectReference a:uri="/b" a:type="SRVB/SVB" a:name="ZUI_X_O4"/><m:property key="Operation">CREATE</m:property></m:object>';
    const withBinding = parse(await (await run('CREATE')).result);
    expect(withBinding.nextStep).toMatch(/ZUI_X_O4 is generated unpublished.*publishServiceBinding/);
  });

  it('refuses to run without a target package', async () => {
    const { handler, request } = make();
    await expect(handler.handle('rapGenGenerate', { genId: 'smbc', refObjectUri: TABLE, transport: 'TR1', content: '{"a":1}' })).rejects.toThrow(/needs the target package/);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('refuses a link that is not at its expected path', async () => {
    const bad = FEED.replace(`${ROOT}/smbc/preview`, `${ROOT}/smbc`);
    const { handler, request } = make(bad);
    await expect(handler.handle('rapGenPreview', { genId: 'smbc', refObjectUri: TABLE, content: CONTENT })).rejects.toThrow(/not at its expected path/);
    expect(request.mock.calls.map(c => c[0])).toEqual(['/sap/bc/adt/repository/generators', `${ROOT}/smbc/schema`]);
  });

  it('accepts the id without hyphen (uiservice for ui-service)', async () => {
    const { handler, request } = make(FEED, CONTENT);
    await handler.handle('rapGenGetContent', { genId: 'uiservice', refObjectUri: TABLE, packageName: 'ZPKG' });
    expect(request.mock.calls[1][0]).toBe(`${ROOT}/ui-service/content`);
  });

  it('explains a failing proposal with the validation messages', async () => {
    const VAL = '<val:validationMessages xmlns:val="x"><val:validationMessage severity="error" shortText="Table ZPARAMS, Field NAME: use domain for character-like key fields"/></val:validationMessages>';
    const request = jest.fn(async (path: string, _o?: any) => {
      if (path === '/sap/bc/adt/repository/generators') return { status: 200, body: FEED, headers: {} };
      if (path.endsWith('/validation')) return { status: 200, body: VAL, headers: {} };
      throw Object.assign(new Error('Not Found'), { status: 404 });
    });
    const handler = new RapGeneratorHandlers({ httpClient: { request } } as any);
    await expect(handler.handle('rapGenGetContent', { genId: 'smbc', refObjectUri: TABLE, packageName: 'ZPKG' }))
      .rejects.toThrow(/rejects .*use domain for character-like key fields/);
    expect(request.mock.calls[2][1].qs).toEqual({ referencedObject: TABLE, package: 'ZPKG', checks: 'package,referencedobject,authorization' });
  });

  it('keeps the original error when validation passes', async () => {
    const request = jest.fn(async (path: string, _o?: any) => {
      if (path === '/sap/bc/adt/repository/generators') return { status: 200, body: FEED, headers: {} };
      if (path.endsWith('/validation')) return { status: 200, body: '<m severity="info" shortText="ok"/>', headers: {} };
      throw Object.assign(new Error('Not Found'), { status: 404 });
    });
    const handler = new RapGeneratorHandlers({ httpClient: { request } } as any);
    await expect(handler.handle('rapGenGetSchema', { genId: 'smbc', refObjectUri: TABLE, packageName: 'ZPKG' })).rejects.toThrow(/Not Found/);
  });

  it('names the offered ids when the generator is not in the feed', async () => {
    const { handler } = make();
    await expect(handler.handle('rapGenGetContent', { genId: 'nope', refObjectUri: TABLE, packageName: 'Z' })).rejects.toThrow(/Available: smbc, ui-service/);
  });

  it('falls back to the fixed-root API for uiservice when the system has no feed', async () => {
    const { handler, client } = make(new Error('404'));
    const res = parse(await handler.handle('rapGenGetContent', { genId: 'uiservice', refObjectUri: TABLE, packageName: 'Z' }));
    expect(res).toEqual({ legacy: true });
    expect(client.rapGenGetContent).toHaveBeenCalledWith('uiservice', TABLE, 'Z');
  });

  it('does not fall back for generators the fixed-root API cannot serve', async () => {
    const { handler } = make(new Error('404'));
    await expect(handler.handle('rapGenGetContent', { genId: 'smbc', refObjectUri: TABLE, packageName: 'Z' })).rejects.toThrow();
  });
});

describe('rapGenRun', () => {
  const OK = '<DATA><SEVERITY>OK</SEVERITY><SHORT_TEXT>fine</SHORT_TEXT></DATA>';
  const PREVIEW = '<a:objectReferences><a:objectReference a:uri="/sap/bc/adt/bct/smbc/zp" a:type="SMBC/BC" a:name="ZP" a:description="CREATE"/><a:objectReference a:uri="/sap/bc/adt/businessservices/bindings/zui_p" a:type="SRVB/SVB" a:name="ZUI_P" a:description="CREATE"/></a:objectReferences>';
  function runMake(opts: { contentValidation?: string; preview?: string } = {}) {
    const request = jest.fn(async (path: string, o: any = {}) => {
      if (path === '/sap/bc/adt/repository/generators') return { status: 200, body: FEED, headers: {} };
      if (path.endsWith('/schema')) return { status: 200, body: SCHEMA, headers: {} };
      if (path.endsWith('/content')) return { status: 200, body: CONTENT, headers: {} };
      if (path.endsWith('/validation')) return { status: 200, body: o.method === 'POST' ? (opts.contentValidation ?? OK) : OK, headers: {} };
      if (path.endsWith('/preview')) return { status: 200, body: opts.preview ?? PREVIEW, headers: {} };
      if (path === '/sap/bc/adt/activation') return { status: 200, body: '', headers: {} };
      return { status: 200, body: PREVIEW, headers: {} };
    });
    const client: any = { httpClient: { request }, publishServiceBinding: jest.fn(async () => ({})) };
    return { request, client, handler: new RapGeneratorHandlers(client) };
  }
  const base = { genId: 'smbc', refObjectUri: TABLE, packageName: 'ZPKG' };

  it('stops after the preview on dryRun and applies overrides', async () => {
    const { request, handler } = runMake();
    const r = parse(await handler.handle('rapGenRun', { ...base, dryRun: true, overrides: '{"general.referencedObjectName": "ZOTHER"}' }));
    expect(r).toMatchObject({ completed: true, dryRun: true });
    expect(r.steps.content.general.referencedObjectName).toBe('ZOTHER');
    expect(r.steps.preview.map((o: any) => o.name)).toEqual(['ZP', 'ZUI_P']);
    expect(request.mock.calls.some(c => c[0] === '/sap/bc/adt/activation')).toBe(false);
  });

  it('generates, activates the planned objects and publishes the binding', async () => {
    const { request, client, handler } = runMake();
    const r = parse(await handler.handle('rapGenRun', { ...base, transport: 'TR1' }));
    expect(r.completed).toBe(true);
    const act = request.mock.calls.find(c => c[0] === '/sap/bc/adt/activation');
    expect(act![1].body).toContain('adtcore:uri="/sap/bc/adt/bct/smbc/zp"');
    expect(client.publishServiceBinding).toHaveBeenCalledWith('ZUI_P', '0001');
    expect(r.steps.published).toEqual(['ZUI_P']);
  });

  it('reports the failing step and generates nothing when the content is invalid', async () => {
    const { request, handler } = runMake({ contentValidation: '<a:m severity="Error" shortText="name taken"/>' });
    const r = parse(await handler.handle('rapGenRun', { ...base, transport: 'TR1' }));
    expect(r).toMatchObject({ completed: false, failedStep: 'contentValidation' });
    expect(request.mock.calls.some(c => /\/smbc$|\/smbc\?/.test(c[0]) && c[1]?.method === 'POST')).toBe(false);
  });

  it('stops when the preview shows an object that already exists', async () => {
    const { handler } = runMake({ preview: '<a:objectReferences><a:objectReference a:uri="/u" a:type="DDLS/DF" a:name="ZI_X" a:description="UPDATE"/></a:objectReferences>' });
    const r = parse(await handler.handle('rapGenRun', { ...base, transport: 'TR1' }));
    expect(r).toMatchObject({ completed: false, failedStep: 'preview' });
  });
});
