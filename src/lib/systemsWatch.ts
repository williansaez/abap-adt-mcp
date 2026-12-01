import fs from 'fs';

/**
 * Call onChange when the systems file is created, changed or removed. Polls
 * the mtime and size (fs.watchFile): plain fs.watch misses editors that write
 * by rename and is unreliable on synced folders (OneDrive). Does not keep the
 * process alive.
 */
export function watchSystemsFile(file: string, onChange: () => void, intervalMs = 2000): () => void {
  const listener = (curr: fs.Stats, prev: fs.Stats) => {
    if (curr.mtimeMs !== prev.mtimeMs || curr.size !== prev.size) onChange();
  };
  fs.watchFile(file, { interval: intervalMs, persistent: false }, listener);
  return () => fs.unwatchFile(file, listener);
}
