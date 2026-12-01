import { sourceCache } from '../lib/sourceCache';

jest.mock('puppeteer-core', () => ({}));
process.env.SAP_SYSTEMS = JSON.stringify({
  DEV: { url: 'https://dev.invalid', authType: 'basic', user: 'u', password: 'p', client: '100' },
  QAS: { url: 'https://qas.invalid', authType: 'basic', user: 'u', password: 'p', client: '100' },
});
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { AbapAdtServer } = require('../index');

const URL = '/sap/bc/adt/oo/classes/zcl_x/source/main';

function server(texts: Record<string, string | Error>) {
  const s: any = new AbapAdtServer();
  const real = s.dispatch.bind(s);
  s.dispatch = jest.fn(async (name: string, args: any, onRetry: any) => {
    if (name !== 'getObjectSource') return real(name, args, onRetry);
    const t = texts[args.destination];
    if (t instanceof Error) throw t;
    sourceCache.set(s.getDestination(args.destination).adtClient, args.objectSourceUrl, t);
    return {};
  });
  return s;
}
const call = async (s: any) => JSON.parse((await s.dispatch('compareSystems', { destination: 'DEV', otherDestination: 'QAS', objectSourceUrl: URL }, () => {})).content[0].text);

describe('compareSystems', () => {
  it('reports identical sources without a diff', async () => {
    const r = await call(server({ DEV: 'a\nb\n', QAS: 'a\nb\n' }));
    expect(r).toMatchObject({ identical: true, linesAdded: 0, linesRemoved: 0 });
    expect(r.diff).toBeUndefined();
  });

  it('returns a diff from destination to otherDestination', async () => {
    const r = await call(server({ DEV: 'a\nb\n', QAS: 'a\nc\n' }));
    expect(r).toMatchObject({ identical: false, linesAdded: 1, linesRemoved: 1 });
    expect(r.diff).toContain('-b');
    expect(r.diff).toContain('+c');
  });

  it('names the system where the object is missing', async () => {
    const r = await call(server({ DEV: 'a\n', QAS: Object.assign(new Error('not found'), { err: 404, status: 404 }) }));
    expect(r.missingOn).toEqual(['QAS']);
  });
});
