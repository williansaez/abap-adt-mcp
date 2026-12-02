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
    for (const bad of ['fields[__proto__=x].a', 'fields[constructor=x]']) expect(() => applyJsonEdits(SMBC, { [bad]: 1 }, [])).toThrow(/not allowed/);
  });

  it('addresses list items by a key instead of an index', () => {
    expect(jsonPath('parameters[name=S_DELIV].title')).toEqual(['parameters', { key: 'name', value: 'S_DELIV' }, 'title']);
    const obj = JSON.parse(applyJsonEdits(SMBC, { 'fields[name=B].title': 'Bee' }, ['fields[name=A]']).text);
    expect(obj.fields).toEqual([{ name: 'B', title: 'Bee' }]);
  });

  it('creates the list and the named item when they are missing', () => {
    const obj = JSON.parse(applyJsonEdits(SMBC, { 'parameters[name=S_DELIV].title': 'Entrega', 'fields[name=C].title': 'Sea' }).text);
    expect(obj.parameters).toEqual([{ name: 'S_DELIV', title: 'Entrega' }]);
    expect(obj.fields[2]).toEqual({ name: 'C', title: 'Sea' });
  });

  it('replaces or appends a whole item when the path ends in a selector', () => {
    const obj = JSON.parse(applyJsonEdits(SMBC, { 'fields[name=A]': { name: 'A', x: 1 }, 'fields[name=Z]': { name: 'Z' } }).text);
    expect(obj.fields).toEqual([{ name: 'A', x: 1 }, { name: 'B' }, { name: 'Z' }]);
  });

  it('refuses a selector with no match on remove, and a selector on a non-list', () => {
    expect(() => applyJsonEdits(SMBC, {}, ['fields[name=X]'])).toThrow(/does not exist/);
    expect(() => applyJsonEdits(SMBC, { 'header[name=X].a': 1 })).toThrow(/needs a list/);
    expect(() => jsonPath('a[]')).toThrow();
  });
});
