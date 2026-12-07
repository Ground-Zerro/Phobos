import fs from 'node:fs/promises';
import { afterEach, expect, test, vi } from 'vitest';
import { WarpInterface } from '../../server/utils/WarpInterface';

vi.mock('node:fs/promises', { spy: true });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test.each([false, true])(
  'preserves the WARP startup error with rollback failures=%s',
  async (failRollback) => {
    const startupError = new Error('partial startup');
    const rollbackError = new Error('rollback failed');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const update = vi.fn().mockResolvedValue(undefined);
    if (failRollback) update.mockRejectedValue(rollbackError);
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
    let startupAttempted = false;
    const exec = vi.fn(async (command: string) => {
      if (command === 'wg-quick up warp0') {
        startupAttempted = true;
        throw startupError;
      }
      if (startupAttempted && failRollback) throw rollbackError;
      return '';
    });
    vi.stubGlobal('exec', exec);
    vi.mocked(fs.readFile).mockResolvedValue('previous config');
    vi.mocked(fs.writeFile).mockResolvedValue();

    if (failRollback) {
      vi.mocked(fs.writeFile)
        .mockResolvedValueOnce(undefined)
        .mockRejectedValue(rollbackError);
    }

    await expect(WarpInterface.enable()).rejects.toBe(startupError);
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
    expect(warn).toHaveBeenCalledTimes(failRollback ? 4 : 0);
  }
);
