import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { exec, execFile } from '../../server/utils/cmd';

beforeEach(() => {
  // The commands and process-group signals used by this test are POSIX.
  vi.stubGlobal(
    'process',
    Object.create(process, { platform: { value: 'linux' } })
  );
});
afterEach(() => vi.unstubAllGlobals());

test('preserves stdin, trimmed output and error diagnostics', async () => {
  await expect(execFile('cat', [], { input: ' hello \n' })).resolves.toBe(
    'hello'
  );
  await expect(exec('printf "command failed" >&2; exit 1')).rejects.toThrow(
    'command failed'
  );
});

test('stops a shell command and its descendant at the deadline', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'phobos-timeout-'));
  try {
    const marker = join(directory, 'late-write');
    await expect(
      execFile(
        'bash',
        ['-c', '(sleep 0.4; touch "$1") & wait', 'test', marker],
        { timeoutMs: 100 }
      )
    ).rejects.toThrow('timed out');
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(await readdir(directory)).toEqual([]);
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});

test('returns foreground output without stopping a background job that inherits its pipes', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'phobos-background-'));
  try {
    const marker = join(directory, 'background-finished');
    await expect(
      execFile(
        'bash',
        [
          '-c',
          '(sleep 0.75; printf "background\\n" >&2 && touch "$1") & printf "ready\\n"',
          'test',
          marker,
        ],
        {
          timeoutMs: 350,
        }
      )
    ).resolves.toBe('ready');
    await vi.waitFor(
      async () => {
        expect(await readdir(directory)).toEqual(['background-finished']);
      },
      { timeout: 2000 }
    );
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});
