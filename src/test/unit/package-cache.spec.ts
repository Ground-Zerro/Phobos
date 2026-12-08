import { afterEach, expect, test, vi } from 'vitest';
import { PhobosPackage } from '../../server/utils/PhobosPackage';

vi.mock('~~/server/utils/TlsInfo', () => ({}));

afterEach(() => {
  PhobosPackage.invalidate();
  vi.unstubAllGlobals();
});

test.each([1, undefined])(
  'invalidates an in-progress archive build for key %s',
  async (key) => {
    const staleCredentials = Promise.withResolvers<{
      login: string;
      password: string;
    }>();
    const ensureCredentials = vi
      .fn()
      .mockReturnValueOnce(staleCredentials.promise)
      .mockResolvedValue({
        login: 'current-login',
        password: 'current-password',
      });
    vi.stubGlobal('Database', {
      interfaces: { get: async () => ({ serverPublicDomain: 'example.test' }) },
      userConfigs: { get: async () => ({}) },
      clients: {
        get: async () => ({ id: 1, name: 'Test' }),
        ensureSocks5Credentials: ensureCredentials,
      },
      obfuscatorPresets: {
        getForClient: async () => ({
          mode: 'SOCKS5',
          masking: 'NONE',
          extPort: 51862,
        }),
      },
    });
    const stale = PhobosPackage.build(1);
    await vi.waitFor(() => expect(ensureCredentials).toHaveBeenCalledTimes(1));
    PhobosPackage.invalidate(key);
    const current = await PhobosPackage.build(1);
    staleCredentials.resolve({ login: 'old-login', password: 'old-password' });
    expect((await stale).equals(current)).toBe(false);
    expect((await PhobosPackage.build(1)) === current).toBe(true);
    expect(ensureCredentials).toHaveBeenCalledTimes(2);
  }
);
