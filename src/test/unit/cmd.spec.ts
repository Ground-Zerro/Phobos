import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { exec, execFile } from '../../server/utils/cmd';

describe.runIf(process.platform === 'linux')('system commands', () => {
  test('passes stdin and returns trimmed output', async () => {
    await expect(execFile('cat', [], { input: ' hello \n' })).resolves.toBe(
      'hello'
    );
  });

  test('reports the logged command and stderr instead of the raw command', async () => {
    await expect(
      exec('echo key-material >/dev/null; printf denied >&2; exit 3', {
        log: 'masked command',
      })
    ).rejects.toThrowError(
      /^Command failed \(exit code 3\): masked command\ndenied$/
    );
  });

  test('stops the whole process group at the deadline', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'phobos-cmd-'));
    try {
      const marker = join(directory, 'late-write');
      await expect(
        execFile(
          'bash',
          ['-c', '(sleep 0.4; touch "$1") & wait', 'cmd', marker],
          { timeoutMs: 100 }
        )
      ).rejects.toThrow('timed out after 100 ms');
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect(await readdir(directory)).toEqual([]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test('stops a command that exceeds the output limit', async () => {
    await expect(
      execFile('head', ['-c', '2000000', '/dev/zero'])
    ).rejects.toThrow('output limit exceeded');
  });

  test('survives a command that exits before reading its input', async () => {
    await expect(
      execFile('bash', ['-c', 'sleep 0.05; exit 3'], {
        input: 'x'.repeat(1_000_000),
      })
    ).rejects.toThrow('exit code 3');
  });
});
