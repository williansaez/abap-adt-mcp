import fs from 'fs';
import os from 'os';
import path from 'path';
import { adtTraceCallback, redactHeaders, setTraceSwitch, traceIdle, traceState } from '../adtTrace';

describe('adtTrace', () => {
  it('keeps header names and lengths but never secret values', () => {
    const out = redactHeaders({
      Cookie: 'SAP_SESSIONID_E74_900=abcdef; sap-contextid=SID%3aANON%3a123',
      'set-cookie': ['sap-contextid=SID%3aANON%3a123; path=/sap/bc/adt; HttpOnly', 'sap-usercontext=sap-client=900; path=/'],
      authorization: 'Basic dXNlcjpwdw==',
      'x-csrf-token': 'TOKEN123',
      'content-type': 'text/plain',
    });
    expect(JSON.stringify(out)).not.toMatch(/abcdef|ANON|dXNlcjpwdw|TOKEN123/);
    expect(out.Cookie).toBe('SAP_SESSIONID_E74_900(6) sap-contextid(16)');
    expect(out['set-cookie']).toEqual(['sap-contextid(16); path=/sap/bc/adt; HttpOnly', 'sap-usercontext(14); path=/']);
    expect(out['content-type']).toBe('text/plain');
  });

  it('is off without MCP_ADT_TRACE_FILE and appends one redacted line per request with it', () => {
    const idle = fs.mkdtempSync(path.join(os.tmpdir(), 'adt-trace-home-'));
    adtTraceCallback('DEV', {}, idle)({ request: { method: 'GET', uri: '/x' }, response: { statusCode: 200 } });
    expect(fs.readdirSync(idle)).toEqual([]);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'adt-trace-')), 'trace.jsonl');
    const cb = adtTraceCallback('DEV', { MCP_ADT_TRACE_FILE: file })!;
    cb({
      id: 7, stateful: true, duration: 12,
      request: { method: 'POST', uri: '/sap/bc/adt/programs/programs/zx', params: { _action: 'LOCK' }, headers: { Cookie: 'a=secret' } },
      response: { statusCode: 200, headers: { 'set-cookie': ['sap-contextid=XYZ; path=/'] }, body: '<x>' + 'y'.repeat(1000) },
    });
    cb({
      id: 8, stateful: true, duration: 3,
      request: { method: 'PUT', uri: '/sap/bc/adt/programs/programs/zx/source/main', params: {}, headers: {} },
      response: { statusCode: 423, headers: {}, body: '<exc:exception>' + 'z'.repeat(1000) },
    });
    const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(2);
    const rec = JSON.parse(lines[0]);
    expect(rec).toMatchObject({ destination: 'DEV', id: 7, stateful: true, method: 'POST', uri: '/sap/bc/adt/programs/programs/zx', status: 200 });
    expect(rec.requestHeaders.Cookie).toBe('a(6)');
    expect(rec.responseHeaders['set-cookie']).toEqual(['sap-contextid(3); path=/']);
    // a successful answer keeps no text; an error keeps the first 300 characters of its text
    expect(rec.error).toBeUndefined();
    expect(rec.bodyHead).toBeUndefined();
    expect(JSON.parse(lines[1]).error.length).toBe(300);
    // abap-adt-api reports most errors as a message without a body; secrets in it are redacted
    cb({ id: 9, request: { method: 'GET', uri: '/sap/bc/adt/x', headers: {} }, response: { statusCode: 404, headers: {}, statusMessage: 'Resource ZX does not exist (Authorization: Bearer abc.def.ghi)' } });
    const last = JSON.parse(fs.readFileSync(file, 'utf8').trim().split('\n')[2]);
    expect(last.error).toMatch(/^Resource ZX does not exist/);
    expect(last.error).not.toMatch(/abc\.def\.ghi/);
    expect(lines[0]).not.toMatch(/secret|XYZ/);
  });

  describe('console switch', () => {
    const ev = { id: 1, request: { method: 'GET', uri: '/sap/bc/adt/x', headers: {} }, response: { statusCode: 200, headers: {} } };
    const home = () => fs.mkdtempSync(path.join(os.tmpdir(), 'adt-trace-home-'));
    const dirOf = (h: string) => path.join(h, '.abap-adt-mcp');
    afterEach(() => jest.useRealTimers());

    it('reports where the state comes from', () => {
      const h = home();
      expect(traceState({}, h)).toEqual({ on: false, source: 'off', file: path.join(dirOf(h), 'trace.jsonl') });
      setTraceSwitch(true, dirOf(h));
      expect(traceState({}, h)).toMatchObject({ on: true, source: 'switch', file: path.join(dirOf(h), 'trace.jsonl') });
      expect(fs.statSync(path.join(dirOf(h), 'trace.on')).mode & 0o777).toBe(0o600);
      // the variable wins over the flag file
      expect(traceState({ MCP_ADT_TRACE_FILE: '/x/t.jsonl' }, h)).toEqual({ on: true, source: 'env', file: '/x/t.jsonl' });
      setTraceSwitch(false, dirOf(h));
      expect(traceState({}, h).on).toBe(false);
      setTraceSwitch(false, dirOf(h)); // already off: no error
    });

    it('follows the flag file without rebuilding the callback', () => {
      jest.useFakeTimers({ now: new Date('2026-12-01T10:00:00Z') });
      const h = home(), file = path.join(dirOf(h), 'trace.jsonl');
      const cb = adtTraceCallback('DEV', {}, h);
      const lines = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').length : 0);
      cb(ev);
      expect(lines()).toBe(0);
      setTraceSwitch(true, dirOf(h));
      cb(ev); // the answer is cached for 2 seconds
      expect(lines()).toBe(0);
      jest.setSystemTime(Date.now() + 2100);
      cb(ev);
      expect(lines()).toBe(1);
      setTraceSwitch(false, dirOf(h));
      jest.setSystemTime(Date.now() + 2100);
      cb(ev);
      expect(lines()).toBe(1);
    });

    it('moves the file to .1 past 10 MB', () => {
      const h = home(), file = path.join(dirOf(h), 'trace.jsonl');
      setTraceSwitch(true, dirOf(h));
      fs.writeFileSync(file, 'x'.repeat(10 * 1024 * 1024 + 1));
      adtTraceCallback('DEV', {}, h)(ev);
      expect(fs.statSync(file + '.1').size).toBe(10 * 1024 * 1024 + 1);
      expect(fs.readFileSync(file, 'utf8').trim().split('\n')).toHaveLength(1);
    });

    it('never throws when the file cannot be written', () => {
      const h = home(), blocker = path.join(h, 'file');
      fs.writeFileSync(blocker, '');
      expect(() => adtTraceCallback('DEV', { MCP_ADT_TRACE_FILE: path.join(blocker, 'sub', 't.jsonl') }, h)(ev)).not.toThrow();
    });
  });

  it('keeps the response body only while the switch asks for the payload, redacted and cut', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'adttrace-pay-'));
    const dir = path.join(home, '.abap-adt-mcp'), file = path.join(dir, 'trace.jsonl');
    const ok = { request: { method: 'GET', uri: '/sap/bc/adt/x' }, response: { statusCode: 200, body: 'CLASS zcl. password=hunter2 ' + 'x'.repeat(200_000) } };
    const last = () => JSON.parse(fs.readFileSync(file, 'utf8').trim().split('\n').pop()!);
    setTraceSwitch(true, dir);
    adtTraceCallback('DEV', {}, home)(ok);
    expect(traceState({}, home).payload).toBeUndefined();
    expect(last().responseBody).toBeUndefined();
    setTraceSwitch(true, dir, true);
    expect(traceState({}, home).payload).toBe(true);
    adtTraceCallback('DEV', {}, home)(ok);
    expect(last().responseBody).toHaveLength(100_000);
    expect(last().responseBody).toContain('CLASS zcl. password=[REDACTED]');
    // The variable fixes the trace on without bodies, whatever the flag file says.
    const fixed = path.join(home, 'fixed.jsonl');
    adtTraceCallback('DEV', { MCP_ADT_TRACE_FILE: fixed }, home)(ok);
    expect(JSON.parse(fs.readFileSync(fixed, 'utf8')).responseBody).toBeUndefined();
  });

  it('the switch turns itself off after 10 minutes without a recorded request', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'adttrace-idle-'));
    const dir = path.join(home, '.abap-adt-mcp');
    let told = 0;
    traceIdle.onOff = () => { told++; };
    setTraceSwitch(true, dir);
    setTraceSwitch(false, dir); // turned off by hand: nobody is told
    expect(traceState({}, home).on).toBe(false);
    setTraceSwitch(true, dir);
    const on = traceState({}, home);
    expect(on.on).toBe(true);
    expect(on.offAt).toBeGreaterThan(Date.now() + 9 * 60_000);
    const old = new Date(Date.now() - 11 * 60_000);
    fs.utimesSync(path.join(dir, 'trace.on'), old, old);
    fs.writeFileSync(path.join(dir, 'trace.jsonl'), '{}\n'); // a request recorded just now keeps it on
    expect(traceState({}, home).on).toBe(true);
    fs.utimesSync(path.join(dir, 'trace.jsonl'), old, old);
    expect(told).toBe(0);
    expect(traceState({}, home)).toMatchObject({ on: false, source: 'off' });
    expect(fs.existsSync(path.join(dir, 'trace.on'))).toBe(false);
    expect(traceState({}, home).on).toBe(false);
    expect(told).toBe(1); // once, when it ended itself
    traceIdle.onOff = undefined;
  });
});
