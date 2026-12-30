import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { readHttpOptions, startHttpServer } from '../httpTransport';

it('closes the server of an initialize that opened no session, and keeps the one that did', async () => {
  let made = 0, closed = 0;
  const h = await startHttpServer(() => {
    made++;
    const s = new Server({ name: 'x', version: '1' }, { capabilities: {} });
    const close = s.close.bind(s);
    s.close = async () => { closed++; await close(); };
    return s;
  }, { ...readHttpOptions({ MCP_HTTP_PORT: '0' }, '1'), token: 't' });
  const init = (accept: string) => fetch(`http://127.0.0.1:${h.port}/mcp`, {
    method: 'POST', headers: { authorization: 'Bearer t', 'content-type': 'application/json', accept },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'c', version: '1' } } }),
  });
  try {
    expect((await init('text/plain')).status).toBe(406);
    expect([made, closed, h.sessions()]).toEqual([1, 1, 0]);
    const ok = await init('application/json, text/event-stream');
    await ok.text();
    expect([ok.status, made, closed, h.sessions()]).toEqual([200, 2, 1, 1]);
  } finally { await h.close(); }
  expect(h.sessions()).toBe(0);
});

it('is not idle while a call runs, and counts from the end of the last one', async () => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => { release = r; });
  let entered: () => void = () => undefined;
  const inside = new Promise<void>((r) => { entered = r; });
  const h = await startHttpServer(() => {
    const s = new Server({ name: 'x', version: '1' }, { capabilities: {} });
    const connect = s.connect.bind(s);
    s.connect = async (t) => { entered(); await held; await connect(t); };
    return s;
  }, { ...readHttpOptions({ MCP_HTTP_PORT: '0' }, '1'), token: 't' });
  try {
    const later = () => Date.now() + 3_600_000;
    expect(h.idleMs(later())).toBeGreaterThan(3_500_000);
    const call = fetch(`http://127.0.0.1:${h.port}/mcp`, {
      method: 'POST', headers: { authorization: 'Bearer t', 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'c', version: '1' } } }),
    });
    await inside;
    expect(h.idleMs(later())).toBe(0);
    release();
    await (await call).text();
    await new Promise((r) => setTimeout(r, 50));
    expect(h.idleMs(later())).toBeGreaterThan(3_500_000);
  } finally { release(); await h.close(); }
});
