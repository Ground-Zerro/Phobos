import { afterEach, expect, test, vi } from 'vitest';
import WireGuard from '../../server/utils/WireGuard';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('revokes proxy access of an expired client even when the WireGuard update fails', async () => {
  const toggle = vi.fn().mockResolvedValue(undefined);
  const applyAll = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('Database', {
    clients: {
      getAll: async () => [
        {
          id: 1,
          enabled: true,
          expiresAt: '2000-01-01T00:00:00.000Z',
          installLink: null,
        },
        { id: 2, enabled: true, expiresAt: null, installLink: null },
      ],
      toggle,
    },
  });
  vi.stubGlobal('Obfuscator', { applyAll });
  vi.spyOn(WireGuard, 'saveConfig').mockRejectedValue(new Error('wg busy'));

  await expect(WireGuard.cronJob()).rejects.toThrow('wg busy');

  expect(toggle).toHaveBeenCalledExactlyOnceWith(1, false);
  expect(applyAll).toHaveBeenCalledOnce();
});

test('leaves the obfuscator alone when no client expired', async () => {
  const applyAll = vi.fn();
  vi.stubGlobal('Database', {
    clients: {
      getAll: async () => [
        { id: 1, enabled: true, expiresAt: null, installLink: null },
      ],
      toggle: vi.fn(),
    },
  });
  vi.stubGlobal('Obfuscator', { applyAll });
  const save = vi.spyOn(WireGuard, 'saveConfig');

  await WireGuard.cronJob();

  expect(save).not.toHaveBeenCalled();
  expect(applyAll).not.toHaveBeenCalled();
});
