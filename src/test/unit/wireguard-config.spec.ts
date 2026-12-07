import fs from 'node:fs/promises';
import { afterEach, expect, test, vi } from 'vitest';
import WireGuard from '../../server/utils/WireGuard';

vi.mock('node:fs/promises', { spy: true });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('serializes a config save and restart, publishing each completed file before applying it', async () => {
  const operations: string[] = [];
  const getInterface = vi.fn(async () => ({ name: 'wg0' }));
  vi.stubGlobal('Database', {
    interfaces: { get: getInterface },
    clients: { getAll: async () => [] },
    hooks: { get: async () => ({}) },
    userConfigs: { get: async () => ({}) },
  });
  vi.stubGlobal('WG_ENV', { DISABLE_IPV6: false });
  vi.stubGlobal('wg', {
    generateServerInterface: () => '[Interface]',
    sync: async () => operations.push('sync'),
    down: async () => operations.push('down'),
    up: async () => operations.push('up'),
  });
  vi.stubGlobal('firewall', {
    rebuildRules: async () => operations.push('firewall'),
  });
  const directory = '/etc/wireguard/.phobos-test';
  vi.mocked(fs.mkdtemp).mockResolvedValue(directory);
  vi.mocked(fs.rename).mockImplementation(async () => {
    operations.push('publish');
  });
  vi.mocked(fs.rm).mockResolvedValue();
  const gate = Promise.withResolvers<undefined>();
  vi.mocked(fs.writeFile).mockReturnValueOnce(gate.promise).mockResolvedValue();

  const first = WireGuard.saveConfig();
  const second = WireGuard.Restart();
  await vi.waitFor(() => expect(fs.writeFile).toHaveBeenCalledTimes(1));
  try {
    expect(getInterface).toHaveBeenCalledTimes(1);
    expect(operations).toEqual([]);
    expect(fs.writeFile).toHaveBeenCalledWith(
      `${directory}/config`,
      '[Interface]\n\n',
      {
        mode: 0o600,
        flag: 'wx',
      }
    );
  } finally {
    gate.resolve(undefined);
    await Promise.all([first, second]);
  }

  expect(fs.rename).toHaveBeenCalledWith(
    `${directory}/config`,
    '/etc/wireguard/wg0.conf'
  );
  expect(operations).toEqual([
    'publish',
    'sync',
    'firewall',
    'down',
    'publish',
    'up',
    'firewall',
  ]);

  vi.mocked(fs.writeFile).mockRejectedValueOnce(new Error('disk full'));
  await expect(WireGuard.saveConfig()).rejects.toThrow('disk full');
  expect(fs.rename).toHaveBeenCalledTimes(2);
  expect(fs.rm).toHaveBeenCalledTimes(3);
  await WireGuard.saveConfig();
  expect(fs.rename).toHaveBeenCalledTimes(3);
});
