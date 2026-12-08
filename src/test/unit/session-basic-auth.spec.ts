import type { H3Event } from 'h3';
import { afterEach, expect, test, vi } from 'vitest';
import { getCurrentUser } from '../../server/utils/session';

vi.mock('~~/server/utils/TlsInfo', () => ({ hasActiveTlsCert: () => true }));

afterEach(() => vi.unstubAllGlobals());

function stubBasicAuth(user: { totpVerified: boolean }) {
  vi.stubGlobal('WG_ENV', { INSECURE: false });
  vi.stubGlobal('Database', {
    general: {
      getSessionConfig: async () => ({
        sessionPassword: 'session-password',
        sessionTimeout: 3600,
        allowInsecureHttpLogin: false,
      }),
    },
    users: {
      getByUsername: async () => ({
        id: 1,
        username: 'admin',
        password: 'hash',
        enabled: true,
        ...user,
      }),
    },
  });
  vi.stubGlobal('getSession', async () => ({ data: {} }));
  vi.stubGlobal(
    'getHeader',
    () => `Basic ${Buffer.from('admin:secret').toString('base64')}`
  );
  vi.stubGlobal('isPasswordValid', async () => true);
  vi.stubGlobal('createError', (error: object) =>
    Object.assign(new Error('rejected'), error)
  );
}

test('accepts Basic Authorization for an account without two-factor authentication', async () => {
  stubBasicAuth({ totpVerified: false });

  await expect(getCurrentUser({} as H3Event)).resolves.toMatchObject({
    id: 1,
  });
});

test('rejects Basic Authorization for an account with two-factor authentication', async () => {
  stubBasicAuth({ totpVerified: true });

  await expect(getCurrentUser({} as H3Event)).rejects.toMatchObject({
    statusCode: 401,
  });
});
