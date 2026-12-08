import { ChildProcess, spawn } from 'node:child_process';
import { afterEach, expect, test, vi } from 'vitest';
import { Obfuscator } from '../../server/utils/Obfuscator';

vi.mock('node:child_process', { spy: true });
vi.mock('#db/repositories/obfuscatorPreset/types', () => ({
  WIREGUARD_PORT_MIN: 51822,
}));
vi.mock(
  '#shared/utils/obfuscation',
  () => import('../../shared/utils/obfuscation')
);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('recovers from a failed spawn and a failed reconcile without retrying stale events', async () => {
  vi.useFakeTimers();
  const presets = [{ id: 1, mode: 'WIREGUARD', masking: 'NONE' }];
  const list = vi.fn().mockResolvedValue(presets);
  list
    .mockResolvedValueOnce(presets)
    .mockRejectedValueOnce(new Error('database busy'));
  vi.stubGlobal('Database', {
    interfaces: { get: async () => ({ port: 51820 }) },
    clients: { provisionSocks5Members: async () => [] },
    obfuscatorPresets: { list },
  });
  const first = new ChildProcess();
  const next = new ChildProcess();
  const spawnPreset = vi
    .mocked(spawn)
    .mockReturnValueOnce(first)
    .mockReturnValue(next);

  await Obfuscator.applyAll();
  first.emit('error', new Error('spawn failed'));
  await vi.advanceTimersByTimeAsync(2000);
  expect(spawnPreset).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(2000);
  expect(spawnPreset).toHaveBeenCalledTimes(2);

  first.emit('exit', 1, null);
  await vi.advanceTimersByTimeAsync(2000);
  expect(spawnPreset).toHaveBeenCalledTimes(2);
  expect(list).toHaveBeenCalledTimes(3);
});
