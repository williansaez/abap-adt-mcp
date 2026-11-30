import { ServiceBindingHandlers, parseV4ServiceGroup, feapV4Url } from '../ServiceBindingHandlers';
import { parseProposal } from '../CodeAnalysisHandlers';

const GROUP = `<?xml version="1.0" encoding="UTF-8"?>
<odatav4:serviceGroup xmlns:odatav4="http://www.sap.com/categories/odatav4" odatav4:published="true" odatav4:serviceUrlPrefix="/sap/opu/odata4/sap/zui_demo_o4/srvd/" adtcore:name="ZUI_DEMO_O4" xmlns:adtcore="http://www.sap.com/adt/core">
  <odatav4:services odatav4:repositoryId="SRVD" odatav4:serviceId="ZUI_DEMO" odatav4:serviceVersion="0001" odatav4:serviceUrl="/sap/opu/odata4/sap/zui_demo_o4/srvd/sap/zui_demo/0001/" odatav4:annotationUrl="" odatav4:created="true">
    <serviceInfo:serviceInformation xmlns:serviceInfo="http://www.sap.com/categories/serviceinformation" serviceInfo:name="ZUI_DEMO" serviceInfo:version="0001">
      <serviceInfo:collection serviceInfo:name="Item" serviceInfo:isLeading="false" serviceInfo:isRoot="false"/>
      <serviceInfo:collection serviceInfo:name="Header" serviceInfo:isLeading="true" serviceInfo:isRoot="true"/>
    </serviceInfo:serviceInformation>
  </odatav4:services>
</odatav4:serviceGroup>`;

const BINDING = `<?xml version="1.0" encoding="utf-8"?>
<srvb:serviceBinding xmlns:srvb="http://www.sap.com/adt/ddic/ServiceBindings" xmlns:adtcore="http://www.sap.com/adt/core" srvb:releaseSupported="false" srvb:published="true" srvb:bindingCreated="true" adtcore:name="ZUI_DEMO_O4" adtcore:type="SRVB/SVB" adtcore:version="active" adtcore:description="d" adtcore:language="EN">
<atom:link xmlns:atom="http://www.w3.org/2005/Atom" href="/sap/bc/adt/businessservices/odatav4/zui_demo_o4" rel="http://www.sap.com/categories/odatav4" type="application/vnd.sap.adt.businessservices.odatav4.v2+xml" title="ODATAV4"/>
<atom:link xmlns:atom="http://www.w3.org/2005/Atom" href="versions" rel="http://www.sap.com/adt/relations/versions" title="Historic versions"/>
<adtcore:packageRef adtcore:uri="/sap/bc/adt/packages/%24tmp" adtcore:type="DEVC/K" adtcore:name="$TMP"/>
<srvb:services srvb:name="ZUI_DEMO">
<srvb:content srvb:version="0001" srvb:releaseState="NOT_RELEASED">
<srvb:serviceDefinition adtcore:uri="/sap/bc/adt/ddic/srvd/sources/zui_demo" adtcore:type="SRVD/SRV" adtcore:name="ZUI_DEMO"/>
</srvb:content>
</srvb:services>
<srvb:binding srvb:type="ODATA" srvb:version="V4" srvb:category="0">
<srvb:implementation adtcore:name="ZUI_DEMO_O4"/>
</srvb:binding>
</srvb:serviceBinding>`;

const decode = (url: string) => Array.from(decodeURIComponent(new URL(url).searchParams.get('feapParams') || ''))
  .map(c => String.fromCharCode(c.charCodeAt(0) - 20)).join('');

describe('Fiori Elements preview (OData V4)', () => {
  it('parses the service group', () => {
    const g = parseV4ServiceGroup(GROUP);
    expect(g).toMatchObject({ name: 'ZUI_DEMO_O4', published: true });
    expect(g.services[0]).toMatchObject({ serviceUrl: '/sap/opu/odata4/sap/zui_demo_o4/srvd/sap/zui_demo/0001/', serviceName: 'ZUI_DEMO', serviceVersion: '0001' });
    expect(g.services[0].collections.map(c => [c.name, c.isRoot])).toEqual([['Item', false], ['Header', true]]);
  });

  it('encodes the seven feapParams fields shifted by 20 code points', () => {
    const url = feapV4Url('https://host.example:443/sap/bc/adt', { serviceUrl: '/s/', entitySet: 'Header', serviceName: 'ZUI_DEMO', serviceVersion: '0001', binding: 'ZUI_DEMO_O4' }, '100');
    expect(url.startsWith('https://host.example:443/sap/bc/adt/businessservices/odatav4/feap?feapParams=')).toBe(true);
    expect(url.endsWith('&sap-client=100')).toBe(true);
    expect(decode(url)).toBe('/s/##Header######ZUI_DEMO##0001##ZUI_DEMO_O4');
  });

  it('builds one URL per entity set, root first', async () => {
    const request = jest.fn(async (path: string, _o?: any) => ({ status: 200, headers: {}, body: path.includes('/odatav4/') ? GROUP : BINDING }));
    const client: any = {
      baseUrl: 'https://host.example', client: '100',
      searchObject: jest.fn(async () => [{ 'adtcore:name': 'ZUI_DEMO_O4', 'adtcore:uri': '/sap/bc/adt/businessservices/bindings/zui_demo_o4' }]),
      httpClient: { request }
    };
    const res = JSON.parse((await new ServiceBindingHandlers(client).handle('fioriPreviewUrl', { name: 'zui_demo_o4' })).content[0].text);
    expect(res.previews.map((p: any) => p.entitySet)).toEqual(['Header', 'Item']);
    expect(decode(res.previews[0].url)).toBe('/sap/opu/odata4/sap/zui_demo_o4/srvd/sap/zui_demo/0001/##Header######ZUI_DEMO##0001##ZUI_DEMO_O4');
    expect(request.mock.calls[1][1].qs).toEqual({ servicename: 'ZUI_DEMO', serviceversion: '0001', srvdname: 'ZUI_DEMO' });
    expect(res.note).toBeUndefined();
  });
});

describe('fixEdits proposal input', () => {
  it('accepts the proposal as JSON string or object', () => {
    const p = { 'adtcore:uri': '/sap/bc/adt/quickfixes/x', uri: '/u', line: 1, column: 2, userContent: 'a' };
    expect(parseProposal(JSON.stringify(p))).toEqual(p);
    expect(parseProposal(p)).toBe(p);
    expect(() => parseProposal('not json')).toThrow(/proposal must be/);
  });
});
