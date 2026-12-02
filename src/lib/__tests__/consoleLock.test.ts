import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { writeLock, readLiveLock, removeLock, stopProcess, killHungConsole } from '../consoleLock';

const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lock-')), 'sub', 'console.lock');

describe('consoleLock', () => {
  it('round trips for a live pid, mode 0600, and removes only its own', () => {
    writeLock({ pid: process.pid, port: 1234, token: 't' }, file);
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(readLiveLock(file)).toEqual({ pid: process.pid, port: 1234, token: 't' });
    removeLock(process.pid + 1, file);
    expect(fs.existsSync(file)).toBe(true);
    removeLock(process.pid, file);
    expect(readLiveLock(file)).toBeUndefined();
  });

  it('a dead pid, garbage or a missing file is no lock', () => {
    writeLock({ pid: 2 ** 22 + 12345, port: 1, token: 't' }, file);
    expect(readLiveLock(file)).toBeUndefined();
    fs.writeFileSync(file, 'nope');
    expect(readLiveLock(file)).toBeUndefined();
    removeLock(undefined, file);
    expect(readLiveLock(file)).toBeUndefined();
  });

  it('keeps the build in the lock, and stopProcess ends a running process', async () => {
    writeLock({ pid: process.pid, port: 1, token: 't', build: '3.0.0:abc' }, file);
    expect(readLiveLock(file)?.build).toBe('3.0.0:abc');
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    await new Promise((r) => child.once('spawn', r));
    expect(await stopProcess(child.pid!)).toBe(true);
    expect(await stopProcess(2 ** 22 + 12345)).toBe(true); // already gone
  });

  it('killHungConsole ends a stuck console that ignores SIGTERM, and leaves any other process alone', async () => {
    const stuck = spawn(process.execPath, ['-e', "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { stdio: 'ignore' });
    await new Promise((r) => stuck.once('spawn', r));
    const gone = new Promise((r) => stuck.once('exit', r));
    expect(killHungConsole(stuck.pid!, () => '/usr/bin/vim notes.txt')).toBe(false);
    expect(killHungConsole(stuck.pid!, () => { throw new Error('no ps'); })).toBe(false);
    expect(stuck.exitCode).toBeNull();
    expect(killHungConsole(stuck.pid!, () => '/Volumes/X/ABAP ADT MCP.app/Contents/Resources/abap-adt-mcp ui --native --app /x')).toBe(true);
    await gone;
    expect(stuck.signalCode).toBe('SIGKILL');
  });
});
