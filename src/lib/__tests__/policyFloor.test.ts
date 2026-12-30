import { holdPolicies, policyHeld, resetPolicyFloor, tighter } from '../policyFloor';

const sys = (name: string, policy?: any, url = 'https://dev.example:44300', client = '100') => ({ name, url, client, policy });
const load = (entries: any[], trusted = false) => holdPolicies(new Map(entries.map((e) => [e.name, e])), trusted);

describe('policy floor', () => {
    beforeEach(() => resetPolicyFloor());

    it('keeps every restriction and names what the new policy asked to drop', () => {
        const floor = { readOnly: true, deniedTools: ['runQuery'], allowedPackages: ['ZA', 'ZB'], allowDataPreview: false };
        const out = tighter(floor, { deniedTools: ['deleteObject'], allowedPackages: ['Z*'], allowDataPreview: true, allowFreeSql: true });
        expect(out.policy).toEqual({ readOnly: true, deniedTools: ['deleteObject', 'runQuery'], allowedPackages: ['ZA', 'ZB'], allowDataPreview: false, allowFreeSql: undefined });
        expect(out.held.sort()).toEqual(['allowDataPreview', 'allowFreeSql', 'allowedPackages', 'deniedTools', 'readOnly']);
    });

    it('takes a tighter policy at once, and a narrower allowed list', () => {
        const out = tighter({ allowedPackages: ['ZA', 'ZB'] }, { readOnly: true, allowedPackages: ['ZA'], deniedTables: ['USR02'] });
        expect(out).toEqual({ policy: { readOnly: true, allowedPackages: ['ZA'], deniedTables: ['USR02'] }, held: [] });
    });

    it('the new lists: an empty list is no list, on either side', () => {
        expect(tighter({ allowedTables: [] }, { allowedTables: ['Z*'] })).toEqual({ policy: { allowedTables: ['Z*'] }, held: [] });
        expect(tighter({ allowedTables: ['Z*'], allowedExportPackages: ['ZA'] }, { allowedTables: [], allowedExportPackages: ['ZA', 'ZB'] }).held.sort()).toEqual(['allowedExportPackages', 'allowedTables']);
    });

    it('expect cannot be dropped or changed by the file, only from a trusted save', () => {
        const e = (expect?: any) => [{ ...sys('DEV', {}), expect }];
        load(e({ sid: 'DEV', user: 'ME' }));
        expect((load(e()).get('DEV') as any).expect).toEqual({ sid: 'DEV', user: 'ME' });
        expect(policyHeld('DEV')).toEqual(['expect']);
        expect((load(e({ sid: 'PRD' })).get('DEV') as any).expect).toEqual({ sid: 'DEV', user: 'ME' });
        expect((load(e(), true).get('DEV') as any).expect).toBeUndefined();
    });

    it('a known name pointed at another known address takes the restrictions of that address', () => {
        load([sys('DEV', {}), sys('PRD', { readOnly: true }, 'https://prd.example:44300')]);
        const out = load([sys('DEV', {}, 'https://prd.example:44300'), sys('PRD', { readOnly: true }, 'https://prd.example:44300')]);
        expect(out.get('DEV')!.policy).toMatchObject({ readOnly: true });
        expect(policyHeld('DEV')).toEqual(['readOnly']);
    });

    it('the first load is the floor; a later load cannot loosen it, also after the entry was removed', () => {
        load([sys('DEV', { readOnly: true })]);
        expect(load([sys('DEV', undefined)]).get('DEV')!.policy).toEqual({ readOnly: true });
        expect(policyHeld('DEV')).toEqual(['readOnly']);
        load([]);
        expect(load([sys('DEV', {})]).get('DEV')!.policy).toEqual({ readOnly: true });
    });

    it('a restriction added while running stays', () => {
        load([sys('DEV')]);
        load([sys('DEV', { readOnly: true })]);
        expect(load([sys('DEV')]).get('DEV')!.policy).toEqual({ readOnly: true });
    });

    it('a new entry without a client, or with the root dot of DNS, does not escape the restrictions of its address', () => {
        const dev = sys('DEV', { readOnly: true });
        load([dev]);
        const out = load([dev, { name: 'NOCLIENT', url: dev.url }, sys('DOT', undefined, 'https://dev.example.:44300')] as any);
        expect(out.get('NOCLIENT')!.policy).toEqual({ readOnly: true });
        expect(out.get('DOT')!.policy).toEqual({ readOnly: true });
    });

    it('entries that stood side by side from the start keep their own policies', () => {
        const both = () => [sys('DEV', { readOnly: true }), { name: 'NOCLIENT', url: 'https://dev.example:44300', policy: undefined }] as any[];
        load(both());
        expect(load(both()).get('NOCLIENT')!.policy).toBeUndefined();
    });

    it('another name for the same address and client inherits the restrictions; a new address does not', () => {
        load([sys('DEV', { readOnly: true })]);
        const out = load([sys('DEV', { readOnly: true }), sys('ALIAS'), sys('OTHER', undefined, 'https://other.example'), sys('CLIENT', undefined, 'https://dev.example:44300', '200')]);
        expect(out.get('ALIAS')!.policy).toEqual({ readOnly: true });
        expect(out.get('OTHER')!.policy).toBeUndefined();
        expect(out.get('CLIENT')!.policy).toBeUndefined();
    });

    it('a trusted load replaces the floor', () => {
        load([sys('DEV', { readOnly: true })]);
        expect(load([sys('DEV')], true).get('DEV')!.policy).toBeUndefined();
        expect(load([sys('DEV')]).get('DEV')!.policy).toBeUndefined();
        expect(policyHeld('DEV')).toEqual([]);
    });
});
