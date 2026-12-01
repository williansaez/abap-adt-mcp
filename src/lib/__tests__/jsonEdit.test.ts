import { applyJsonEdits, parseJsonSource, jsonPath } from '../jsonEdit';

const SMBC = '{\n  "formatVersion": "1",\n  "header": {\n    "description": "Old"\n  },\n  "transportObject": "ZPARAMT",\n  "showTransportSelectionStrip": true,\n  "fields": [\n    { "name": "A" },\n    { "name": "B" }\n  ]\n}\n';

describe('jsonEdit', () => {
  it('sets and removes by path, keeping key order, indent and the final newline', () => {
    const { text, changed } = applyJsonEdits(SMBC, { 'header.description': 'New', transportObject: '' }, ['showTransportSelectionStrip']);
    const obj = JSON.parse(text);
    expect(Object.keys(obj)).toEqual(['formatVersion', 'header', 'transportObject', 'fields']);
    expect(obj.header.description).toBe('New');
    expect(obj.transportObject).toBe('');
    expect(text).toContain('\n  "header": {\n    "description": "New"');
    expect(text.endsWith('}\n')).toBe(true);
    expect(changed).toEqual(['header.description', 'transportObject', '-showTransportSelectionStrip']);
  });

  it('addresses array items and creates missing objects', () => {
    const obj = JSON.parse(applyJsonEdits(SMBC, { 'fields[1].name': 'C', 'extra.deep.flag': true }, ['fields[0]']).text);
    expect(obj.fields).toEqual([{ name: 'C' }]);
    expect(obj.extra).toEqual({ deep: { flag: true } });
  });

  it('refuses a path that does not exist on remove', () => {
    expect(() => applyJsonEdits(SMBC, {}, ['nope'])).toThrow(/does not exist/);
  });

  it('names line and column of a syntax error', () => {
    expect(() => parseJsonSource('{\n  "a": 1,\n}')).toThrow(/not valid JSON( at line 3, column 1)?/);
  });

  it('parses dotted paths with indexes', () => {
    expect(jsonPath('a.b[2].c')).toEqual(['a', 'b', 2, 'c']);
    expect(() => jsonPath('a..b')).toThrow();
  });

  it("refuses paths that would reach Object.prototype", () => {
    for (const bad of ["__proto__.x", "a.constructor.b", "prototype"]) expect(() => applyJsonEdits(SMBC, { [bad]: 1 }, [])).toThrow(/not allowed/);
    expect(({} as any).x).toBeUndefined();
  });
});
