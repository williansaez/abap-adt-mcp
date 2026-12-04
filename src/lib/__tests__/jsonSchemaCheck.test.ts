import fs from 'fs';
import path from 'path';
import { schemaViolations, schemaUrlOf, checkAgainstPublishedSchema } from '../jsonSchemaCheck';
import { applyJsonEdits } from '../jsonEdit';

const fx = (name: string) => fs.readFileSync(path.join(__dirname, 'fixtures', 'aff', name), 'utf8');
const PAIRS: Array<[string, string]> = [
  ['sajc-v1.json', 'z_aff_example_sajc.sajc.json'],
  ['sajt-v1.json', 'z_aff_example_sajt.sajt.json'],
  ['nrob-v1.json', 'z_aff_nr.nrob.json'],
];

describe('jsonSchemaCheck', () => {
  it.each(PAIRS)('accepts the SAP example of %s', (schema, example) => {
    expect(schemaViolations(JSON.parse(fx(schema)), JSON.parse(fx(example)))).toEqual([]);
  });

  it('names the field and the rule of each violation', () => {
    const schema = JSON.parse(fx('sajc-v1.json'));
    const bad = { formatVersion: '1', header: { description: 'x', originalLanguage: 'en' }, generalInformation: {}, parameters: [{ name: 'P', screenElement: 'slider', colour: 'red' }] };
    const found = schemaViolations(schema, bad).join('\n');
    expect(found).toMatch(/\/generalInformation: must have required property 'className'/);
    expect(found).toMatch(/\/parameters\/0\/screenElement: must be equal to one of the allowed values \(none, checkbox, radioButton, listBox\)/);
    expect(found).toMatch(/\/parameters\/0: must NOT have additional properties \(colour\)/);
  });

  it('keeps an edited example valid, and catches an edit that breaks it', () => {
    const schema = JSON.parse(fx('sajc-v1.json'));
    const ok = applyJsonEdits(fx('z_aff_example_sajc.sajc.json'), { 'parameters[name=S_DELIV]': { name: 'S_DELIV', title: 'Entrega' } }).text;
    expect(schemaViolations(schema, JSON.parse(ok))).toEqual([]);
    const broken = applyJsonEdits(fx('z_aff_example_sajc.sajc.json'), { 'header.description': 'x'.repeat(121) }).text;
    expect(schemaViolations(schema, JSON.parse(broken))).toEqual(['/header/description: must NOT have more than 120 characters']);
  });

  it('gives no verdict on something that is not a schema', () => {
    expect(schemaViolations(undefined, {})).toEqual([]);
    expect(schemaViolations({ type: 'no-such-type' }, {})).toEqual([]);
  });

  it('derives the schema URL from the source URL', () => {
    expect(schemaUrlOf('/sap/bc/adt/applicationjob/catalogs/zx/source/main?version=inactive')).toBe('/sap/bc/adt/applicationjob/catalogs/zx/schema');
  });

  describe('checkAgainstPublishedSchema', () => {
    const http = (body: string | Error) => ({ request: jest.fn(async () => { if (body instanceof Error) throw body; return { body }; }) });
    const url = '/sap/bc/adt/applicationjob/catalogs/zx/source/main';

    it('refuses a source that breaks the published schema', async () => {
      await expect(checkAgainstPublishedSchema(http(fx('sajc-v1.json')), url, { formatVersion: '2' }, {}))
        .rejects.toThrow(/does not fit the schema[\s\S]*\/formatVersion: must be equal to constant/);
    });

    it('passes when the object publishes no schema or the answer is not JSON', async () => {
      await expect(checkAgainstPublishedSchema(http(new Error('404')), url, { anything: 1 }, {})).resolves.toBeUndefined();
      await expect(checkAgainstPublishedSchema(http('<html/>'), url, { anything: 1 }, {})).resolves.toBeUndefined();
    });

    it('can be switched off', async () => {
      const h = http(fx('sajc-v1.json'));
      await expect(checkAgainstPublishedSchema(h, url, { formatVersion: '2' }, { MCP_JSON_SCHEMA_CHECK: 'off' })).resolves.toBeUndefined();
      expect(h.request).not.toHaveBeenCalled();
    });
  });
});
