import { ChildProcess, spawn } from 'node:child_process';
import { afterEach, expect, test, vi } from 'vitest';
import {
  Obfuscator,
  generateSocks5Credentials,
} from '../../server/utils/Obfuscator';

vi.mock('node:child_process', { spy: true });
vi.mock('#db/repositories/obfuscatorPreset/types', () => ({
  WIREGUARD_PORT_MIN: 51822,
}));
vi.mock(
  '#shared/utils/obfuscation',
  () => import('../../shared/utils/obfuscation')
);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('runs a SOCKS5 preset only while it has members with credentials', async () => {
  const members = vi.fn().mockResolvedValue([]);
  vi.stubGlobal('Database', {
    interfaces: { get: async () => ({ port: 51820 }) },
    clients: { provisionSocks5Members: members },
    obfuscatorPresets: {
      list: async () => [
        {
          id: 2,
          mode: 'SOCKS5',
          masking: 'NONE',
          extPort: 51862,
          key: 'key',
          verbose: 'error',
        },
      ],
    },
  });
  const child = new ChildProcess();
  const kill = vi.spyOn(child, 'kill').mockReturnValue(false);
  const spawnPreset = vi.mocked(spawn).mockReturnValue(child);

  await Obfuscator.applyAll();
  expect(spawnPreset).not.toHaveBeenCalled();

  members.mockResolvedValue([
    { presetId: 2, socks5Login: 'second', socks5Password: 'password2' },
    { presetId: 2, socks5Login: 'first', socks5Password: 'password1' },
  ]);
  await Obfuscator.applyAll();
  expect(spawnPreset).toHaveBeenCalledExactlyOnceWith(
    '/usr/local/bin/wg-obfuscator',
    expect.arrayContaining([
      '--mode=socks5',
      '--socks5-users=first:password1,second:password2',
    ]),
    { stdio: 'inherit' }
  );

  members.mockResolvedValue([]);
  await Obfuscator.applyAll();
  expect(kill).toHaveBeenCalledWith('SIGTERM');
  expect(spawnPreset).toHaveBeenCalledTimes(1);
});

test('generates SOCKS5 logins and longer passwords from the safe alphabet', () => {
  const samples = Array.from({ length: 200 }, generateSocks5Credentials);

  for (const { socks5Login, socks5Password } of samples) {
    expect(socks5Login).toMatch(/^[A-Za-z0-9]{5}$/);
    expect(socks5Password).toMatch(/^[A-Za-z0-9]{10}$/);
  }
  expect(new Set(samples.map((s) => s.socks5Password)).size).toBe(200);
});
