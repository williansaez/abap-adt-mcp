import { withStaleSessionHint } from '../activation';

describe('withStaleSessionHint', () => {
    it('adds the hint to a failed activation whose message has an empty name', () => {
        const out = withStaleSessionHint({ success: false, messages: [{ type: 'E', shortText: 'Report or class  is invalid' }] });
        expect(out.hint).toMatch(/dropSession/);
    });
    it('leaves ordinary failures and successes as they are', () => {
        const failed = { success: false, messages: [{ type: 'E', shortText: 'Field "X" is unknown.' }] };
        expect(withStaleSessionHint(failed)).toBe(failed);
        const ok = { success: true, messages: [{ type: 'W', shortText: 'a  b' }] };
        expect(withStaleSessionHint(ok)).toBe(ok);
    });
});
