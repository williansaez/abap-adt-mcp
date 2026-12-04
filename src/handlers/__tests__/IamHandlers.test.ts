import { IamHandlers } from '../IamHandlers';
import { iamCreateBody, nextAssignmentName, checkIamContent, serviceElement } from '../../lib/iam';

const SIA1_XML = '<?xml version="1.0" encoding="utf-8"?><sia1:sia1 adtcore:name="ZABC_CAT" adtcore:type="SIA1" xmlns:sia1="http://www.sap.com/iam/sia1" xmlns:adtcore="http://www.sap.com/adt/core"><sia1:content><sia1:businessCatalogID>ZABC_CAT</sia1:businessCatalogID><sia1:scopeStatus>3</sia1:scopeStatus><sia1:scopeStatusText>On</sia1:scopeStatusText><sia1:publishStatus>p</sia1:publishStatus></sia1:content></sia1:sia1>';
const BUCAPPS = '<sia1:bucapps xmlns:sia1="http://www.sap.com/iam/sia1"><sia1:bucapp><sia1:businessCatalogAppAssignmentID>ZABC_CAT_0001</sia1:businessCatalogAppAssignmentID><sia1:businessCatalogID>ZABC_CAT</sia1:businessCatalogID><sia1:appID>ZABC_MBC</sia1:appID></sia1:bucapp><sia1:bucapp><sia1:businessCatalogAppAssignmentID>ZABC_CAT_0003</sia1:businessCatalogAppAssignmentID><sia1:businessCatalogID>ZABC_CAT</sia1:businessCatalogID><sia1:appID>ZABC_OTHER</sia1:appID></sia1:bucapp></sia1:bucapps>';
const DETAIL = '<sia6:odataServiceDetail xmlns:sia6="http://www.sap.com/iam/sia6"><sia6:srvcType>HT</sia6:srvcType><sia6:relServiceName>ZUI_ABC_O4</sia6:relServiceName><sia6:relServiceType>G4BA</sia6:relServiceType><sia6:typeText>OData V4</sia6:typeText><sia6:srvcName>0123456789ABCDEF0123456789ABCD</sia6:srvcName><sia6:srvcDescription>Maintain A &amp; B</sia6:srvcDescription><sia6:uiadSource/><sia6:auths/></sia6:odataServiceDetail>';
const SIA6_XML = '<?xml version="1.0" encoding="utf-8"?><sia6:sia6 adtcore:name="ZABC_MBC" adtcore:type="SIA6" xmlns:sia6="http://www.sap.com/iam/sia6" xmlns:adtcore="http://www.sap.com/adt/core"><sia6:content><sia6:appID>ZABC_MBC</sia6:appID><sia6:publishStatus/></sia6:content></sia6:sia6>';

function makeHandler(route: (url: string, opts: any) => string = () => '') {
    const client: any = {
        stateful: undefined,
        httpClient: { request: jest.fn(async (url: string, opts: any = {}) => ({ body: route(url, opts), status: 200, headers: {} })) },
        lock: jest.fn(async () => ({ LOCK_HANDLE: 'LH1' })),
        unLock: jest.fn(async () => undefined)
    };
    return { client, handler: new IamHandlers(client) };
}
const parse = (r: any) => JSON.parse(r.content[0].text);

describe('iam lib', () => {
    it('builds the SIA6 creation body with package, app ID and type', () => {
        const xml = iamCreateBody({ type: 'SIA6', name: 'ZABC_MBC', description: 'A & B', packageName: 'ZPKG' });
        expect(xml).toContain('<sia6:sia6 xmlns:sia6="http://www.sap.com/iam/sia6"');
        expect(xml).toContain('adtcore:description="A &amp; B" adtcore:name="ZABC_MBC" adtcore:type="SIA6"');
        expect(xml).toContain('<adtcore:packageRef adtcore:name="ZPKG"/>');
        expect(xml).toContain('<sia6:content><sia6:appID>ZABC_MBC</sia6:appID><sia6:appType>MBC</sia6:appType></sia6:content>');
    });

    it('numbers assignments after the highest existing one', () => {
        expect(nextAssignmentName('ZABC_CAT', ['ZABC_CAT_0001', 'ZABC_CAT_0003', 'OTHER_0009'])).toBe('ZABC_CAT_0004');
        expect(nextAssignmentName('ZABC_CAT', [])).toBe('ZABC_CAT_0001');
    });

    it('refuses content of another object or type', () => {
        expect(() => checkIamContent(SIA6_XML, 'SIA6', 'ZABC_MBC')).not.toThrow();
        expect(() => checkIamContent(SIA6_XML, 'SIA6', 'ZOTHER')).toThrow(/is for "ZABC_MBC"/);
        expect(() => checkIamContent(SIA6_XML, 'SIA1', 'ZABC_MBC')).toThrow(/<sia1:sia1>/);
    });

    it('turns a service detail into the <sia6:service> element of the app', () => {
        expect(serviceElement(DETAIL)).toBe('<sia6:service><sia6:srvcType>HT</sia6:srvcType><sia6:srvcName>0123456789ABCDEF0123456789ABCD</sia6:srvcName><sia6:relServiceName>ZUI_ABC_O4</sia6:relServiceName><sia6:relServiceType>G4BA</sia6:relServiceType><sia6:typeText>OData V4</sia6:typeText><sia6:srvcDescription>Maintain A &amp; B</sia6:srvcDescription><sia6:uiadSource/><sia6:transactionCodeSource/></sia6:service>');
    });
});

describe('IamHandlers', () => {
    it('iamServiceDetail asks with the three parameters SAP requires', async () => {
        const { client, handler } = makeHandler(() => DETAIL);
        const r = parse(await handler.handle('iamServiceDetail', { appName: 'zabc_mbc', serviceName: 'zui_abc_o4' }));
        expect(client.httpClient.request.mock.calls[0][0]).toBe('/sap/bc/adt/aps/cloud/iam/sia6/service/detail');
        expect(client.httpClient.request.mock.calls[0][1].qs).toEqual({ serviceName: 'ZUI_ABC_O4', serviceType: 'G4BA', appName: 'ZABC_MBC' });
        expect(r).toMatchObject({ srvcName: '0123456789ABCDEF0123456789ABCD', relServiceType: 'G4BA' });
        expect(r.serviceXml).toMatch(/^<sia6:service>/);
    });

    it('iamPublishStatus reads catalog state, scope and assigned apps', async () => {
        const { handler } = makeHandler(url => url.endsWith('$bucapps') ? BUCAPPS : SIA1_XML);
        const r = parse(await handler.handle('iamPublishStatus', { type: 'SIA1', name: 'ZABC_CAT' }));
        expect(r).toMatchObject({ published: true, publishStatus: 'p', scopeStatus: 'On' });
        expect(r.apps).toEqual([{ assignment: 'ZABC_CAT_0001', appId: 'ZABC_MBC' }, { assignment: 'ZABC_CAT_0003', appId: 'ZABC_OTHER' }]);
    });

    it('iamPublishStatus does not claim an IAM App is published from its publishStatus', async () => {
        const { handler } = makeHandler(() => SIA6_XML.replace('<sia6:publishStatus/>', '<sia6:publishStatus>p</sia6:publishStatus>'));
        const r = parse(await handler.handle('iamPublishStatus', { type: 'SIA6', name: 'ZABC_MBC' }));
        expect(r.publishStatus).toBe('p');
        expect(r).not.toHaveProperty('published');
    });

    it('createIamObject posts blues XML to the collection with the transport', async () => {
        const { client, handler } = makeHandler();
        const r = parse(await handler.handle('createIamObject', { type: 'SIA6', name: 'ZABC_MBC', packageName: 'ZPKG', transport: 'CB0000000001' }));
        const [url, opts] = client.httpClient.request.mock.calls[0];
        expect(url).toBe('/sap/bc/adt/aps/cloud/iam/sia6');
        expect(opts).toMatchObject({ method: 'POST', qs: { corrNr: 'CB0000000001' }, headers: { 'Content-Type': 'application/vnd.sap.adt.blues.v1+xml' } });
        expect(r).toMatchObject({ created: true, url: '/sap/bc/adt/aps/cloud/iam/sia6/zabc_mbc' });
    });

    it('createIamObject SIA7 picks the next free assignment name of the catalog', async () => {
        const { client, handler } = makeHandler(url => url.endsWith('$bucapps') ? BUCAPPS : '');
        const r = parse(await handler.handle('createIamObject', { type: 'SIA7', businessCatalogId: 'ZABC_CAT', appId: 'ZABC_MBC', packageName: 'ZPKG' }));
        expect(r.name).toBe('ZABC_CAT_0004');
        const body = client.httpClient.request.mock.calls[1][1].body;
        expect(body).toContain('<sia7:businessCatalogID>ZABC_CAT</sia7:businessCatalogID><sia7:appID>ZABC_MBC</sia7:appID>');
    });

    it('createIamObject rejects bad names before calling SAP', async () => {
        const { client, handler } = makeHandler();
        await expect(handler.handle('createIamObject', { type: 'SIA6', name: 'Z ABC', packageName: 'ZPKG' })).rejects.toThrow(/name must be/);
        await expect(handler.handle('createIamObject', { type: 'SIAX', name: 'ZABC', packageName: 'ZPKG' })).rejects.toThrow(/type must be/);
        expect(client.httpClient.request).not.toHaveBeenCalled();
    });

    it('setIamObjectContent locks, PUTs and unlocks', async () => {
        const { client, handler } = makeHandler();
        const r = parse(await handler.handle('setIamObjectContent', { type: 'SIA6', name: 'ZABC_MBC', content: SIA6_XML, transport: 'CB0000000001' }));
        expect(client.lock).toHaveBeenCalledWith('/sap/bc/adt/aps/cloud/iam/sia6/zabc_mbc', undefined);
        const [url, opts] = client.httpClient.request.mock.calls[0];
        expect(url).toBe('/sap/bc/adt/aps/cloud/iam/sia6/zabc_mbc');
        expect(opts).toMatchObject({ method: 'PUT', body: SIA6_XML, qs: { lockHandle: 'LH1', corrNr: 'CB0000000001' } });
        expect(client.unLock).toHaveBeenCalledWith('/sap/bc/adt/aps/cloud/iam/sia6/zabc_mbc', 'LH1');
        expect(r).toMatchObject({ updated: true, lockMode: 'auto' });
    });

    it('setIamObjectContent refuses XML of another object and writes nothing', async () => {
        const { client, handler } = makeHandler();
        await expect(handler.handle('setIamObjectContent', { type: 'SIA6', name: 'ZOTHER', content: SIA6_XML })).rejects.toThrow(/is for "ZABC_MBC"/);
        expect(client.lock).not.toHaveBeenCalled();
        expect(client.httpClient.request).not.toHaveBeenCalled();
    });

    it('publishIamObject posts to the publish resource of each type', async () => {
        const { client, handler } = makeHandler();
        await handler.handle('publishIamObject', { type: 'SIA1', name: 'ZABC_CAT' });
        await handler.handle('publishIamObject', { type: 'SIA6', name: 'ZABC_MBC' });
        expect(client.httpClient.request.mock.calls.map((c: any[]) => [c[0], c[1].method, c[1].qs])).toEqual([
            ['/sap/bc/adt/aps/cloud/iam/sia1/$publish', 'POST', { businessCatalogID: 'ZABC_CAT' }],
            ['/sap/bc/adt/aps/cloud/iam/sia6/publish', 'POST', { application: 'ZABC_MBC' }]
        ]);
    });
});
