/**
 * The bridge a host starts (`abap-adt-mcp connect`): messages reach the application's MCP server, and
 * when that server is replaced the bridge reconnects and repeats the host's initialization.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PassThrough } from 'stream';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { startHttpServer, readHttpOptions, HttpHandle } from '../httpTransport';
import { writeLock } from '../consoleLock';
import { runBridge } from '../bridge';

const serverNamed = (name: string) => () => {
  const s = new Server({ name, version: '1.0.0' }, { capabilities: { tools: {} } });
  s.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [{ name: `tool-of-${name}`, inputSchema: { type: 'object' as const } }] }));
  return s;
};
const start = async (name: string, lockFile: string): Promise<HttpHandle> => {
  const token = `token-${name}`;
  const h = await startHttpServer(serverNamed(name), { ...readHttpOptions({ MCP_HTTP_PORT: '0' }, '1.0.0'), host: '127.0.0.1', token });
  writeLock({ pid: process.pid, port: h.port, token }, lockFile);
  return h;
};

describe('bridge', () => {
  it('forwards to the application and survives the server being replaced', async () => {
    const lockFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'adtbridge-')), 'server.lock');
    let server = await start('first', lockFile);
    const toBridge = new PassThrough(), fromBridge = new PassThrough();
    const answers: any[] = [];
    let buffer = '';
    fromBridge.on('data', (c) => {
      buffer += c.toString();
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) { answers.push(JSON.parse(buffer.slice(0, i))); buffer = buffer.slice(i + 1); }
    });
    const answer = async (id: number) => {
      for (let n = 0; n < 100; n++) { const a = answers.find((x) => x.id === id); if (a) return a; await new Promise((r) => setTimeout(r, 50)); }
      throw new Error(`no answer to ${id}`);
    };
    const send = (m: unknown) => toBridge.write(JSON.stringify(m) + '\n');
    let ended = false;
    await runBridge({ lockFile, start: () => undefined, waitMs: 500, stdio: new StdioServerTransport(toBridge, fromBridge), input: toBridge, onEnd: () => { ended = true; } });

    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'host', version: '1' } } });
    expect((await answer(1)).result.serverInfo.name).toBe('first');
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect((await answer(2)).result.tools[0].name).toBe('tool-of-first');

    // The application restarts (an update): another server, another port and token.
    await server.close();
    server = await start('second', lockFile);
    send({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
    expect((await answer(3)).result.tools[0].name).toBe('tool-of-second');
    expect(answers.filter((a) => String(a.id).startsWith('bridge-init'))).toEqual([]); // the repeated initialize stays inside the bridge

    // No application at all: the host gets an error for its request instead of silence.
    await server.close();
    fs.rmSync(lockFile);
    send({ jsonrpc: '2.0', id: 4, method: 'tools/list' });
    expect((await answer(4)).error.message).toMatch(/did not start/);

    // The host closes its end: the bridge leaves instead of staying behind.
    toBridge.end();
    for (let n = 0; n < 40 && !ended; n++) await new Promise((r) => setTimeout(r, 50));
    expect(ended).toBe(true);
  }, 30000);
});
