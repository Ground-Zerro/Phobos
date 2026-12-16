import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import * as fs from 'node:fs/promises';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  applyTlsMode,
  renewExpiringSelfSigned,
} from '../../server/utils/CertService';
import { readActiveTlsCert, readTlsOrigin } from '../../server/utils/TlsInfo';

vi.mock('node:fs/promises', { spy: true });
vi.mock('../../server/utils/TlsInfo', () => ({
  readActiveTlsCert: vi.fn(),
  readTlsOrigin: vi.fn(),
}));

const actualFs =
  await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
const DAY_MS = 24 * 60 * 60 * 1000;
const SERVER_AUTH_OID = '1.3.6.1.5.5.7.3.1';

const setAllowInsecureHttpLogin = vi.fn();

function certificate(days: number) {
  return execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      '/dev/null',
      '-subj',
      '/CN=old',
      '-days',
      String(days),
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
  );
}

function writtenCertificate() {
  const call = vi
    .mocked(fs.writeFile)
    .mock.calls.find(([path]) => String(path).endsWith('/fullchain.pem'));
  return call && new X509Certificate(String(call[1]));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fs.mkdir).mockResolvedValue(undefined);
  vi.mocked(fs.writeFile).mockResolvedValue();
  vi.mocked(fs.symlink).mockResolvedValue();
  vi.mocked(fs.rm).mockImplementation((path, options) =>
    String(path).startsWith('/app/certs/')
      ? Promise.resolve()
      : actualFs.rm(path, options)
  );
  vi.stubGlobal('Database', {
    general: { setAllowInsecureHttpLogin },
    userConfigs: { get: async () => ({ host: 'vpn.example.com' }) },
    interfaces: {
      get: async () => ({
        serverPublicIpV4: '203.0.113.10',
        serverPublicIpV6: '2001:db8::10',
      }),
    },
  });
});

describe('self-signed certificate', () => {
  test('is a server certificate for the host and public addresses', async () => {
    await applyTlsMode({ mode: 'self-signed' });

    const cert = writtenCertificate();
    expect(cert?.ca).toBe(false);
    expect(cert?.keyUsage).toEqual([SERVER_AUTH_OID]);
    expect(cert?.subjectAltName).toBe(
      'DNS:vpn.example.com, IP Address:203.0.113.10, IP Address:2001:DB8:0:0:0:0:0:10'
    );
    const lifetime =
      cert!.validToDate.getTime() - cert!.validFromDate.getTime();
    expect(lifetime).toBe(825 * DAY_MS);
    expect(fs.symlink).toHaveBeenCalledWith(
      '/app/certs/self-vpn.example.com',
      '/app/certs/active'
    );
    expect(setAllowInsecureHttpLogin).toHaveBeenCalledWith(false);
  });
});

test('skip mode removes the active certificate', async () => {
  await applyTlsMode({ mode: 'skip' });

  expect(fs.rm).toHaveBeenCalledWith('/app/certs/active', { force: true });
  expect(setAllowInsecureHttpLogin).toHaveBeenCalledWith(true);
  expect(fs.writeFile).not.toHaveBeenCalled();
});

describe('renewal', () => {
  test.each([
    { origin: 'self-signed', days: 10, renewed: true },
    { origin: 'self-signed', days: 60, renewed: false },
    { origin: 'imported', days: 10, renewed: false },
  ] as const)(
    '$origin certificate valid for $days days: renewed=$renewed',
    async ({ origin, days, renewed }) => {
      vi.mocked(readTlsOrigin).mockReturnValue(origin);
      vi.mocked(readActiveTlsCert).mockReturnValue({
        cert: certificate(days),
        key: '',
      });

      expect(await renewExpiringSelfSigned()).toBe(renewed);
      expect(writtenCertificate()?.subject.trim()).toBe(
        renewed ? 'CN=vpn.example.com' : undefined
      );
    }
  );

  test('does nothing without an active certificate', async () => {
    vi.mocked(readTlsOrigin).mockReturnValue('self-signed');
    vi.mocked(readActiveTlsCert).mockReturnValue(null);

    expect(await renewExpiringSelfSigned()).toBe(false);
  });
});
