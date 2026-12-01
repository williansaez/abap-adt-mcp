import { DdicHandlers, withFixValuesElement } from '../DdicHandlers';

const META = { name: 'ZDO_TEST', description: 'Test', language: 'EN', masterLanguage: 'EN', masterSystem: 'X', responsible: 'DEV', packageName: '$TMP' };
const props = (extra: any = {}) => ({
  typeInformation: { datatype: 'CHAR', length: 30, decimals: 0 },
  outputInformation: { length: 30, style: '', conversionExit: '', signExists: false, lowercase: false, ampmFormat: false },
  ...extra
});

async function bodyOf(properties: any) {
  const request = jest.fn(async (_u: string, _o?: any) => ({ status: 200, body: '', headers: {} }));
  const handler = new DdicHandlers({ httpClient: { request, isStateful: true } } as any);
  await handler.handle('setDomainProperties', {
    domainUrl: '/sap/bc/adt/ddic/domains/zdo_test', properties: JSON.stringify(properties), metaData: JSON.stringify(META), lockHandle: 'L1'
  });
  return request.mock.calls[0][1]!.body as string;
}

describe('setDomainProperties', () => {
  it('sends valueInformation with an empty fixValues element when the domain has no fixed values', async () => {
    for (const p of [props(), props({ valueInformation: { fixValues: [] } })]) {
      const body = await bodyOf(p);
      expect(body).toMatch(/<doma:valueInformation>[\s\S]*<doma:fixValues\/>[\s\S]*<\/doma:valueInformation>/);
    }
  });

  it('keeps fixed values as they are', async () => {
    const body = await bodyOf(props({ valueInformation: { fixValues: [{ low: 'A', text: 'Alpha' }] } }));
    expect(body).toContain('<doma:low>A</doma:low>');
    expect(body).not.toContain('<doma:fixValues/>');
  });

  it('leaves other bodies alone', () => {
    expect(withFixValuesElement(undefined)).toBeUndefined();
    expect(withFixValuesElement('<x/>')).toBe('<x/>');
  });
});
