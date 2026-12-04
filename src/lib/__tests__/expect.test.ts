import { expectMismatch, parseExpect } from '../expect';

const BODY = '{"systemID":"DEV","userName":"DEVELOPER","userFullName":"A Developer","client":"080","language":"EN"}';

describe('expect', () => {
  it('reads the block and ignores an empty one', () => {
    expect(parseExpect({ sid: ' dev ', user: '' })).toEqual({ sid: 'dev', user: undefined });
    expect(parseExpect({})).toBeUndefined();
    expect(parseExpect(undefined)).toBeUndefined();
  });

  it('passes when system, client and user are the expected ones', () => {
    expect(expectMismatch({ sid: 'dev', user: 'developer' }, '080', BODY)).toBeUndefined();
    expect(expectMismatch({ sid: 'DEV' }, undefined, BODY)).toBeUndefined();
  });

  it('names what differs, and refuses an answer it cannot read', () => {
    expect(expectMismatch({ sid: 'PRD' }, '080', BODY)).toMatch(/system ID is DEV, expected PRD/);
    expect(expectMismatch({ sid: 'DEV' }, '100', BODY)).toMatch(/client is 080, expected 100/);
    expect(expectMismatch({ user: 'OTHER' }, '080', BODY)).toMatch(/user is DEVELOPER, expected OTHER/);
    expect(expectMismatch({ sid: 'DEV' }, '080', '<html>logon</html>')).toMatch(/did not say/);
    expect(expectMismatch({ sid: 'DEV' }, '080', undefined)).toMatch(/did not say/);
  });
});
