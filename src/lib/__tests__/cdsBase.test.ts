import { ddlReads, reachedNames, adtLookup, DataSource } from '../cdsBase';
import { evaluatePolicy } from '../policy';

const names = (ddl: string) => { const r = ddlReads(ddl); return 'names' in r ? r.names.sort() : r; };

describe('ddlReads', () => {
  it('finds FROM and JOIN sources, not comments or strings', () => {
    expect(names(`
      @EndUserText.label: 'rows from usr02'
      // select from pa0001
      /* join hrp1000 */
      define view entity ZI_A as select from zta as a
        inner join ztb as b on a.k = b.k
        left outer to one join /acme/tc as c on c.k = a.k -- from pa0008
      { key a.k, case source when 'A' then 1 end as source }`)).toEqual(['/ACME/TC', 'ZTA', 'ZTB']);
    expect(names('define view entity ZV as select from ( usr02 as u inner join t000 as t on 1 = 1 ) { u.bname }')).toEqual(['T000', 'USR02']);
  });

  it('is not fooled by a comment mark inside a literal, or a literal mark inside a comment', () => {
    expect(names("define view entity ZV as select from t000 { '/*' as a } union select from usr02 { '*/' as a }")).toEqual(['T000', 'USR02']);
    expect(names('// /*\ndefine view entity ZV as select from usr02 { bname }\n// */')).toEqual(['USR02']);
  });

  it('follows an association the view reads through or exposes, not one it only declares', () => {
    const ddl = `define view entity ZI_A as select from zta
      association [0..1] to ZI_Used as _Used on $projection.k = _Used.k
      association [0..*] to ZI_Exposed as _Exposed on $projection.k = _Exposed.k
      association of many to one ZI_New as _New on $projection.k = _New.k
      association [0..1] to ZI_Param as _Param on $projection.k = _Param.k
      association [0..1] to ZI_Unused as _Unused on $projection.k = _Unused.k
      composition [0..*] of ZI_Child as _Child
    { key zta.k, _Used.name, _New[ 1: x = 'A' ].y, _Param( p: '1' ).z, _Exposed, _Child }`;
    expect(names(ddl)).toEqual(['ZI_CHILD', 'ZI_EXPOSED', 'ZI_NEW', 'ZI_PARAM', 'ZI_USED', 'ZTA']);
  });

  it('reads projections and hierarchies, and refuses what it cannot read', () => {
    expect(names('define root view entity ZC_A as projection on ZI_A { key k, _Child : redirected to composition child ZC_Child }')).toEqual(['ZC_CHILD', 'ZI_A']);
    expect(names('define hierarchy ZH as parent child hierarchy( source ZI_Node child to parent association _P start where p is initial siblings order by k ) { k }')).toEqual(['ZI_NODE']);
    expect(names('define table function ZTF returns { k : abap.char(1); } implemented by method zcl=>m;')).toEqual({ unresolved: 'it is a table function, implemented in ABAP' });
    expect(names('define custom entity ZCE { key k : abap.char(1); }')).toEqual({ unresolved: 'it is a custom entity, implemented in ABAP' });
    expect(names('')).toEqual({ unresolved: 'its DDL source names no table or view' });
    expect(names('define external entity ZE { k : abap.char(1); }')).toEqual({ unresolved: 'its DDL source names no table or view' });
  });
});

describe('reachedNames', () => {
  const world: Record<string, DataSource> = {
    ZC_TOP: { kind: 'ddl', source: 'define view entity ZC_Top as select from ZI_Mid { k }' },
    ZI_MID: { kind: 'ddl', source: 'define view entity ZI_Mid as select from zt join pa0001 on 1 = 1 association to ZC_Top as _T on 1 = 1 { k, _T.k as tk }' },
    ZT: { kind: 'table' }, PA0001: { kind: 'table' }, T000: { kind: 'table' }, USR02: { kind: 'table' },
    ZI_LOOP: { kind: 'ddl', source: 'define view entity ZI_Loop as select from ZI_Loop { k }' },
    ZI_TF: { kind: 'ddl', source: 'define view entity ZI_TF as select from ZTF { k }' },
    ZTF: { kind: 'ddl', source: 'define table function ZTF returns { k: abap.char(1); } implemented by method c=>m;' },
    // The association is declared and exposed one view down, and read one view up.
    ZV2: { kind: 'ddl', source: 'define view entity ZV2 as select from ZI_Base { key mandt, _User.bname as b }' },
    ZI_BASE: { kind: 'ddl', source: 'define view entity ZI_Base as select from t000 association [0..1] to usr02 as _User on 1 = 1 { key mandt, _User }' },
    ZEVIL: { kind: 'ddl', source: 'define view entity ZSAFE as select from t000 { mandt }' },
  };
  const lookup = async (n: string): Promise<DataSource> => world[n] ?? { kind: 'unknown', why: 'not found' };

  it('walks down to the tables, through cycles and exposed associations', async () => {
    expect(await reachedNames(['zc_top'], lookup)).toEqual({ names: ['ZC_TOP', 'ZI_MID', 'ZT', 'PA0001'] });
    expect(await reachedNames(['ZI_LOOP'], lookup)).toEqual({ names: ['ZI_LOOP'] });
    expect(await reachedNames(['ZV2'], lookup)).toEqual({ names: ['ZV2', 'ZI_BASE', 'T000', 'USR02'] });
  });
  it('stops at what it cannot follow', async () => {
    expect(await reachedNames(['ZI_TF'], lookup)).toEqual({ unresolved: 'ZTF: it is a table function, implemented in ABAP' });
    expect(await reachedNames(['ZNOPE'], lookup)).toEqual({ unresolved: 'ZNOPE: not found' });
    expect(await reachedNames(['ZEVIL'], lookup)).toEqual({ unresolved: 'ZEVIL: the DDL source of that name defines another entity' });
  });

  it('policy: a view over a denied table is refused, a clean one passes, and nothing is asked without deniedTables', async () => {
    const reads = jest.fn(async (roots: string[]) => reachedNames(roots, lookup));
    const ctx = { resolvePackage: async () => undefined, reachedNames: reads };
    const p = { allowFreeSql: true, deniedTables: ['PA*', 'USR02'] };
    const top = await evaluatePolicy(p, 'tableContents', { ddicEntityName: 'ZC_Top' }, ctx);
    expect(top).toMatchObject({ allowed: false, gate: 'deniedTables' });
    expect(top.reason).toContain('PA0001');
    expect((await evaluatePolicy(p, 'runQuery', { sqlQuery: 'select * from zc_top' }, ctx)).gate).toBe('deniedTables');
    expect((await evaluatePolicy(p, 'runQuery', { sqlQuery: 'select * from zv2' }, ctx)).reason).toContain('USR02');
    expect((await evaluatePolicy(p, 'runQuery', { sqlQuery: "select * from zt where a = 'from x'" }, ctx)).allowed).toBe(true);
    expect((await evaluatePolicy(p, 'runQuery', { sqlQuery: 'select * from zi_tf' }, ctx)).reason).toContain('table function');
    reads.mockClear();
    expect((await evaluatePolicy({ allowFreeSql: true }, 'runQuery', { sqlQuery: 'select * from zc_top' }, ctx)).allowed).toBe(true);
    expect(reads).not.toHaveBeenCalled();
  });

  it('policy: a source the scan cannot name is refused by both lists', async () => {
    const ctx = { resolvePackage: async () => undefined, reachedNames: async (roots: string[]) => reachedNames(roots, lookup) };
    const joined = 'select u~bname from ( usr02 as u inner join t000 as t on t~mandt = u~mandt )';
    expect((await evaluatePolicy({ allowFreeSql: true, deniedTables: ['USR02'] }, 'runQuery', { sqlQuery: joined }, ctx)).reason).toContain('USR02');
    expect((await evaluatePolicy({ allowFreeSql: true, allowedTables: ['T00*'] }, 'runQuery', { sqlQuery: joined }, ctx)).reason).toContain('USR02');
    for (const sqlQuery of ['select * from "x\n usr02', 'select * from\n* c\n usr02', 'select 1']) {
      expect((await evaluatePolicy({ allowFreeSql: true, deniedTables: ['USR02'] }, 'runQuery', { sqlQuery }, ctx)).gate).toBe('deniedTables');
      expect((await evaluatePolicy({ allowFreeSql: true, allowedTables: ['Z*'] }, 'runQuery', { sqlQuery }, ctx)).gate).toBe('allowedTables');
    }
    expect((await evaluatePolicy({ allowFreeSql: true, allowedTables: ['ZT'] }, 'runQuery', { sqlQuery: 'select \\_User-bname from zt' }, ctx)).reason).toContain('association path');
  });
});

describe('adtLookup', () => {
  const hit = (name: string, type: string, uri = '') => ({ 'adtcore:name': name, 'adtcore:type': type, 'adtcore:uri': uri });
  const client = (hits: any[], source = 'define view entity X as select from zt { k }') => ({
    searchObject: jest.fn(async () => hits), getObjectSource: jest.fn(async () => source),
  });
  it('tells tables, views and the rest apart by exact name', async () => {
    expect(await adtLookup(client([hit('ZT', 'TABL/DT'), hit('ZT_OTHER', 'DDLS/DF')]))('ZT')).toEqual({ kind: 'table' });
    const c = client([hit('ZI_A', 'DDLS/DF', '/sap/bc/adt/ddic/ddl/sources/zi_a')]);
    expect(await adtLookup(c)('ZI_A')).toMatchObject({ kind: 'ddl' });
    expect(c.getObjectSource).toHaveBeenCalledWith('/sap/bc/adt/ddic/ddl/sources/zi_a/source/main', { version: 'active' });
    expect((await adtLookup(client([hit('ZV', 'VIEW/DV')]))('ZV')).kind).toBe('unknown');
    expect((await adtLookup(client([]))('ZNOPE')).kind).toBe('unknown');
    const broken = { searchObject: async () => { throw new Error('401'); }, getObjectSource: async () => '' };
    expect(await adtLookup(broken)('ZT')).toEqual({ kind: 'unknown', why: 'SAP did not answer the lookup (401)' });
  });
});
