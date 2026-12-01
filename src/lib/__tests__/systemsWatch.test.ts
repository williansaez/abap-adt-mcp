import fs from 'fs';
import os from 'os';
import path from 'path';
import { watchSystemsFile } from '../systemsWatch';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('watchSystemsFile', () => {
  it('calls back once per change and stops when asked', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'adtwatch-')), 'systems.json');
    const onChange = jest.fn();
    const stop = watchSystemsFile(file, onChange, 50);
    await wait(150);
    expect(onChange).not.toHaveBeenCalled();
    fs.writeFileSync(file, '{}');
    await wait(250);
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
    fs.writeFileSync(file, '{"a":1}');
    await wait(250);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
