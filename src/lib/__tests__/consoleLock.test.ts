import fs from 'fs';
import os from 'os';
import path from 'path';
import { writeLock, readLiveLock, removeLock } from '../consoleLock';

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
});
