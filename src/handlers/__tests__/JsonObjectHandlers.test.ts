import fs from 'fs';
import path from 'path';
import { JsonObjectHandlers } from '../JsonObjectHandlers';
import { actionInputBody, blueCreateBody, findJsonCollection, objectActions, parseActionResult } from '../../lib/jsonObjects';

const fx = (name: string) => fs.readFileSync(path.join(__dirname, '..', '..', 'lib', '__tests__', 'fixtures', 'aff', name), 'utf8');
const CAT = '/sap/bc/adt/applicationjob/catalogs';
const DISCOVERY = [{
    title: 'Application Jobs',
    collection: [
        {
            href: CAT, title: 'Application Job Catalog Entry',
            templateLinks: [
                { rel: 'http://www.sap.com/wbobj/applicationjobs/sajc/properties', template: `${CAT}/{object_name}{?corrNr,lockHandle,version,accessMode,_action}` },
                { rel: 'http://www.sap.com/adt/categories/objects/new/schema/additional', template: `${CAT}/$new/schema{?relatedObjectUri}` }
            ]
        },
        { href: `${CAT}/$schema`, templateLinks: [], title: 'Server driven framework - Schema' },
        { href: '/sap/bc/adt/numberranges/objects', title: 'Number Range Object', templateLinks: [{ rel: 'http://www.sap.com/wbobj/numberrangeobjects/nrobnro/properties', template: '/sap/bc/adt/numberranges/objects/{object_name}' }] }
    ]
}];
const INITIAL = '{\n  "formatVersion": "1",\n  "header": {\n    "description": "Job",\n    "originalLanguage": "en"\n  },\n  "generalInformation": {\n    "className": ""\n  }\n}';
const OBJECT_XML = `<?xml version="1.0" encoding="utf-8"?><blue:blueSource adtcore:name="ZJOB_CAT" adtcore:type="SAJC" adtcore:version="inactive" xmlns:blue="http://www.sap.com/wbobj/blue" xmlns:adtcore="http://www.sap.com/adt/core">`
    + `<atom:link href="./zjob_cat/source/main" rel="http://www.sap.com/adt/relations/source" type="application/json" xmlns:atom="http://www.w3.org/2005/Atom"/>`
    + `<atom:link href="${CAT}/zjob_cat/actions/synchronize" rel="http://www.sap.com/adt/relations/objecttypeactions/synchronize" type="application/vnd.sap.adt.serverdriven.actions.model.result.v1+xml" title="Server driven framework - Action synchronize" xmlns:atom="http://www.w3.org/2005/Atom"/>`
    + `</blue:blueSource>`;
const SYNCED = '{\n  "formatVersion": "1",\n  "header": {\n    "description": "Job",\n    "originalLanguage": "en"\n  },\n  "generalInformation": {\n    "className": "ZCL_JOB"\n  },\n  "parameters": [\n    {\n      "name": "S_DELIV"\n    }\n  ]\n}';
const RESULT = `<?xml version="1.0" encoding="utf-8"?><actions:actionResult status="OK" xmlns:actions="http://www.sap.com/adt/actions"><actions:message><actions:shortText>Parameters were synchronized with class ZCL_JOB</actions:shortText></actions:message>`
    + `<genericui:modelInstance xmlns:genericui="http://www.sap.com/adt/genericui"><genericui:source><adtcore:content adtcore:type="application/json" adtcore:encoding="base64" xmlns:adtcore="http://www.sap.com/adt/core">${Buffer.from(SYNCED).toString('base64')}</adtcore:content></genericui:source></genericui:modelInstance></actions:actionResult>`;

function make(route: (url: string, opts: any) => string | Error = () => '', lock: any = { LOCK_HANDLE: 'LH1', CORRNR: '' }) {
    const calls: Array<[string, any]> = [];
    const client: any = {
        stateful: undefined, language: 'PT',
        adtDiscovery: jest.fn(async () => DISCOVERY),
        httpClient: {
            request: jest.fn(async (url: string, opts: any = {}) => {
                calls.push([url, opts]);
                const body = route(url, opts);
                if (body instanceof Error) throw body;
                return { body, status: 200, headers: {} };
            })
        },
        lock: jest.fn(async () => lock),
        unLock: jest.fn(async () => undefined)
    };
    return { client, calls, handler: new JsonObjectHandlers(client) };
}
const parse = (r: any) => JSON.parse(r.content[0].text);
const sajcRoute = (source = INITIAL) => (url: string, opts: any) => {
    if (url.endsWith('/$new/schema')) return '{"properties":{"className":{"type":"string"}},"required":["className"]}';
    if (url.endsWith('/schema') || url.endsWith('/$schema')) return fx('sajc-v1.json');
    if (url.endsWith('/actions/synchronize')) return RESULT;
    if (url.endsWith('/source/main')) return opts.method === 'PUT' ? '' : source;
    if (url === `${CAT}/zjob_cat`) return OBJECT_XML;
    return '';
};

describe('jsonObjects lib', () => {
    it('finds the collection of a type from the discovery link relation, with or without the subtype', () => {
        expect(findJsonCollection(DISCOVERY, 'sajc')).toEqual({ type: 'SAJC', title: 'Application Job Catalog Entry', collectionUrl: CAT, newSchemaUrl: `${CAT}/$new/schema` });
        expect(findJsonCollection(DISCOVERY, 'NROB/NRO')?.collectionUrl).toBe('/sap/bc/adt/numberranges/objects');
        expect(findJsonCollection(DISCOVERY, 'CLAS/OC')).toBeUndefined();
        expect(() => findJsonCollection(DISCOVERY, 'not a type')).toThrow(/type must be/);
    });

    it('builds the creation envelope and escapes what goes into it', () => {
        const xml = blueCreateBody({ type: 'SAJC', name: 'ZJOB_CAT', description: 'A & "B"', packageName: 'ZPKG', language: 'pt' });
        expect(xml).toContain('<blue:blueSource xmlns:blue="http://www.sap.com/wbobj/blue"');
        expect(xml).toContain('adtcore:description="A &amp; &quot;B&quot;" adtcore:language="PT" adtcore:name="ZJOB_CAT" adtcore:type="SAJC" adtcore:masterLanguage="PT">');
        expect(xml).toContain('<adtcore:packageRef adtcore:name="ZPKG"/>');
        expect(xml).not.toContain('responsible');
        expect(blueCreateBody({ type: 'SAJC', name: 'Z', description: 'd', packageName: 'P', responsible: 'USER1' })).toContain('adtcore:responsible="USER1"');
    });

    it('reads the actions of an object and the result of one', () => {
        expect(objectActions(OBJECT_XML)).toEqual([{ name: 'synchronize', url: `${CAT}/zjob_cat/actions/synchronize`, title: 'Server driven framework - Action synchronize' }]);
        expect(parseActionResult(RESULT)).toEqual({ status: 'OK', message: 'Parameters were synchronized with class ZCL_JOB', content: SYNCED });
        expect(parseActionResult('<actions:actionResult status="ERROR" xmlns:actions="x"><actions:message><actions:shortText>No &amp; go</actions:shortText></actions:message></actions:actionResult>'))
            .toEqual({ status: 'ERROR', message: 'No & go' });
    });

    it('wraps the JSON of the editor as the action input', () => {
        const xml = actionInputBody('{"a":"<b> & c"}', 'inactive');
        expect(xml).toContain('<adtcore:content adtcore:type="application/json">{&quot;a&quot;:&quot;&lt;b&gt; &amp; c&quot;}</adtcore:content>');
        expect(xml).toContain('<genericui:contextEntry key="model_version" value="inactive"/>');
    });
});

describe('JsonObjectHandlers', () => {
    it('describes a type with its schema and creation fields', async () => {
        const { handler } = make(sajcRoute());
        const out = parse(await handler.handle('jsonObjectType', { type: 'SAJC' }));
        expect(out).toMatchObject({ type: 'SAJC', collectionUrl: CAT, creationRequired: ['className'], creationFields: { className: { type: 'string' } } });
        expect(out.schema.title).toBe('Application Job Catalog Entry');
    });

    it('refuses a type the system does not expose', async () => {
        const { handler } = make();
        await expect(handler.handle('jsonObjectType', { type: 'APLO/TYP' })).rejects.toThrow(/has no collection in the ADT discovery/);
    });

    it('creates the object and, with set, writes the content under one lock', async () => {
        const { handler, client, calls } = make(sajcRoute(), { LOCK_HANDLE: 'LH1', CORRNR: 'DEVK900001' });
        const out = parse(await handler.handle('createJsonObject', {
            type: 'sajc', name: 'zjob_cat', description: 'Job', packageName: 'zpkg',
            set: { 'generalInformation.className': 'ZCL_JOB', 'parameters[name=S_DELIV].title': 'Entrega' }
        }));
        const post = calls.find(c => c[1].method === 'POST')!;
        expect(post[0]).toBe(CAT);
        expect(post[1].qs).toEqual({ corrNr: '' });
        expect(post[1].headers['Content-Type']).toBe('application/vnd.sap.adt.blues.v2+xml');
        expect(post[1].body).toContain('adtcore:name="ZJOB_CAT"');
        expect(post[1].body).toContain('adtcore:language="PT"');
        const put = calls.find(c => c[1].method === 'PUT')!;
        expect(put[0]).toBe(`${CAT}/zjob_cat/source/main`);
        // A package that records changes: the request of the lock goes with the write.
        expect(put[1].qs).toEqual({ lockHandle: 'LH1', corrNr: 'DEVK900001' });
        expect(JSON.parse(put[1].body)).toMatchObject({ generalInformation: { className: 'ZCL_JOB' }, parameters: [{ name: 'S_DELIV', title: 'Entrega' }] });
        expect(client.unLock).toHaveBeenCalledWith(`${CAT}/zjob_cat`, 'LH1');
        expect(out).toMatchObject({ created: true, url: `${CAT}/zjob_cat`, transport: 'DEVK900001', changed: ['generalInformation.className', 'parameters[name=S_DELIV].title'] });
    });

    it('sends the creation outside the stateful session and locks inside it', async () => {
        const seen: Record<string, any> = {};
        const made: any = make((url, opts) => { if (opts.method === 'POST') seen.post = made.client.stateful; return sajcRoute()(url, opts); });
        made.client.lock = jest.fn(async () => { seen.lock = made.client.stateful; return { LOCK_HANDLE: 'LH1', CORRNR: '' }; });
        await made.handler.handle('createJsonObject', { type: 'SAJC', name: 'ZJOB_CAT', description: 'Job', packageName: 'ZPKG' });
        expect(seen).toEqual({ post: 'stateless', lock: 'stateful' });
    });

    it('names the request the system generated even when no content is written', async () => {
        const { handler, client, calls } = make(sajcRoute(), { LOCK_HANDLE: 'LH1', CORRNR: 'DEVK900001' });
        const out = parse(await handler.handle('createJsonObject', { type: 'sajc', name: 'zjob_cat', description: 'Job', packageName: 'zpkg' }));
        expect(out).toMatchObject({ created: true, transport: 'DEVK900001' });
        expect(out.next).toContain('transport DEVK900001');
        expect(calls.some(c => c[1].method === 'PUT')).toBe(false);
        expect(client.unLock).toHaveBeenCalledWith(`${CAT}/zjob_cat`, 'LH1');
    });

    it('reports a created object whose content breaks the schema, without writing it', async () => {
        const { handler, client, calls } = make(sajcRoute());
        const out = parse(await handler.handle('createJsonObject', { type: 'SAJC', name: 'ZJOB_CAT', description: 'Job', packageName: 'ZPKG', set: { 'generalInformation.colour': 'red' } }));
        expect(out).toMatchObject({ created: true, contentWritten: false });
        expect(out.contentError).toMatch(/must NOT have additional properties \(colour\)/);
        expect(out.next).toMatch(/do not create it again/);
        expect(calls.some(c => c[1].method === 'PUT')).toBe(false);
        expect(client.unLock).toHaveBeenCalled();
    });

    it('refuses bad names before anything is sent', async () => {
        const { handler, calls } = make(sajcRoute());
        await expect(handler.handle('createJsonObject', { type: 'SAJC', name: 'Z" x="', description: 'd', packageName: 'ZPKG' })).rejects.toThrow(/name must be/);
        await expect(handler.handle('createJsonObject', { type: 'SAJC', name: 'ZOK', description: 'd', packageName: 'Z PKG' })).rejects.toThrow(/packageName must be/);
        await expect(handler.handle('createJsonObject', { type: 'SAJC', name: 'ZOK', description: 'd', packageName: 'ZPKG', language: 'english' })).rejects.toThrow(/language must be/);
        expect(calls.some(c => c[1].method === 'POST')).toBe(false);
    });

    it('lists the actions of an object', async () => {
        const { handler } = make(sajcRoute());
        expect(parse(await handler.handle('jsonObjectAction', { objectUrl: `${CAT}/zjob_cat/source/main` })).actions.map((a: any) => a.name)).toEqual(['synchronize']);
        await expect(handler.handle('jsonObjectAction', { objectUrl: `${CAT}/zjob_cat`, action: 'publish' })).rejects.toThrow(/offers no action "publish" \(it offers: synchronize\)/);
    });

    it('runs an action with the current content and returns what it proposes, saving nothing', async () => {
        const { handler, calls } = make(sajcRoute());
        const out = parse(await handler.handle('jsonObjectAction', { objectUrl: `${CAT}/zjob_cat`, action: 'synchronize' }));
        const post = calls.find(c => c[1].method === 'POST')!;
        expect(post[0]).toBe(`${CAT}/zjob_cat/actions/synchronize`);
        expect(post[1].qs).toEqual({ lockHandle: 'LH1' });
        expect(post[1].body).toContain('value="inactive"');
        expect(out).toMatchObject({ action: 'synchronize', actionStatus: 'OK', applied: false, content: { parameters: [{ name: 'S_DELIV' }] } });
        expect(out.next).toMatch(/apply=true/);
        expect(calls.some(c => c[1].method === 'PUT')).toBe(false);
    });

    it('writes the proposed content back with apply', async () => {
        const { handler, calls } = make(sajcRoute());
        const out = parse(await handler.handle('jsonObjectAction', { objectUrl: `${CAT}/zjob_cat`, action: 'synchronize', apply: true, transport: 'DEVK900001' }));
        const put = calls.find(c => c[1].method === 'PUT')!;
        expect(put[1]).toMatchObject({ body: SYNCED, qs: { lockHandle: 'LH1', corrNr: 'DEVK900001' } });
        expect(out.applied).toBe(true);
    });
});
