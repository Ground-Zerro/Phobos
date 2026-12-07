import fs from 'node:fs/promises';
import { afterEach, expect, test, vi } from 'vitest';
import { WarpInterface } from '../../server/utils/WarpInterface';

vi.mock('node:fs/promises', { spy: true });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('removes partial routing and restores the previous config when WARP fails to start', async () => {
  const update = vi.fn();
  vi.stubGlobal('WG_ENV', { DISABLE_IPV6: false });
  vi.stubGlobal('Database', {
    warp: {
      isRegistered: async () => true,
      get: async () => ({ privateKey: 'replacement' }),
    },
    interfaces: {
      get: async () => ({
        name: 'wg0',
        ipv4Cidr: '10.0.0.0/24',
        ipv6Cidr: 'fd00::/64',
      }),
      update,
    },
  });
  const exec = vi.fn(async (command: string) => {
    if (command === 'wg-quick up warp0') throw new Error('partial startup');
    return '';
  });
  vi.stubGlobal('exec', exec);
  vi.mocked(fs.readFile).mockResolvedValue('previous config');
  vi.mocked(fs.writeFile).mockResolvedValue();

  await expect(WarpInterface.enable()).rejects.toThrow('partial startup');
  expect(exec).toHaveBeenCalledWith(
    expect.stringContaining('ip rule del fwmark 9224')
  );
  expect(exec).toHaveBeenCalledWith(
    expect.stringContaining('ip -6 rule del fwmark 9224')
  );
  expect(fs.writeFile).toHaveBeenLastCalledWith(
    '/etc/wireguard/warp0.conf',
    'previous config',
    { mode: 0o600 }
  );
  expect(update).toHaveBeenCalledExactlyOnceWith({ egressMode: 'wan' });
});
