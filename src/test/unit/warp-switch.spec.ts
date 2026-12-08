import fs from 'node:fs/promises';
import { afterEach, expect, test, vi } from 'vitest';
import { WarpInterface } from '../../server/utils/WarpInterface';

vi.mock('node:fs/promises', { spy: true });

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const HANDSHAKES = 'peer\t1700000000';
const ROTATE_PORT = 'wg set warp0 listen-port 0';
const IMPORTED = {
  privateKey: 'imported',
  peerPublicKey: 'peer',
  endpoint: 'example.com:2408',
  addressV4: '172.16.0.2',
  addressV6: '',
  mtu: 1280,
  presharedKey: '',
  dns: '',
  persistentKeepalive: 0,
};

function stubWarp({ active = false } = {}) {
  const interfaceUpdate = vi.fn().mockResolvedValue(undefined);
  const warpUpdate = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('WG_ENV', { DISABLE_IPV6: false });
  vi.stubGlobal('Database', {
    warp: {
      isRegistered: async () => true,
      get: async () => ({ privateKey: 'replacement' }),
      update: warpUpdate,
    },
    interfaces: {
      get: async () => ({
        name: 'wg0',
        ipv4Cidr: '10.0.0.0/24',
        ipv6Cidr: 'fd00::/64',
        egressMode: active ? 'warp' : 'wan',
        enabled: true,
      }),
      update: interfaceUpdate,
    },
  });
  vi.mocked(fs.readFile).mockResolvedValue('previous config');
  vi.mocked(fs.writeFile).mockResolvedValue();
  return { interfaceUpdate, warpUpdate };
}

function expectRoutingCleanup(exec: ReturnType<typeof vi.fn>) {
  expect(exec).toHaveBeenCalledWith(
    expect.stringContaining('ip rule del fwmark 9224')
  );
  expect(exec).toHaveBeenCalledWith(
    expect.stringContaining('ip -6 rule del fwmark 9224')
  );
}

test.each([false, true])(
  'keeps the egress mode and the original error when wg-quick up fails, rollback failures=%s',
  async (failRollback) => {
    const startupError = new Error('partial startup');
    const rollbackError = new Error('rollback failed');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { interfaceUpdate } = stubWarp();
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
    if (failRollback) {
      vi.mocked(fs.writeFile)
        .mockResolvedValueOnce(undefined)
        .mockRejectedValue(rollbackError);
    }

    await expect(WarpInterface.enable()).rejects.toBe(startupError);

    expectRoutingCleanup(exec);
    expect(fs.writeFile).toHaveBeenLastCalledWith(
      '/etc/wireguard/warp0.conf',
      'previous config',
      { mode: 0o600 }
    );
    expect(interfaceUpdate).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(failRollback ? 3 : 0);
  }
);

test('switches to WAN when the WARP endpoint never answers the handshake', async () => {
  vi.useFakeTimers();
  const { interfaceUpdate } = stubWarp();
  const exec = vi.fn(async () => '');
  vi.stubGlobal('exec', exec);

  const enabling = expect(WarpInterface.enable()).rejects.toThrow(
    'WARP handshake failed'
  );
  await vi.runAllTimersAsync();
  await enabling;

  expectRoutingCleanup(exec);
  expect(interfaceUpdate).toHaveBeenCalledExactlyOnceWith({
    egressMode: 'wan',
  });
});

test('restores the active tunnel without saving a rejected imported config', async () => {
  const { interfaceUpdate, warpUpdate } = stubWarp({ active: true });
  const startupError = new Error('import startup');
  let attempts = 0;
  const exec = vi.fn(async (command: string) => {
    if (command === 'wg-quick up warp0' && attempts++ === 0) {
      throw startupError;
    }
    return command.includes('latest-handshakes') ? HANDSHAKES : '';
  });
  vi.stubGlobal('exec', exec);

  await expect(WarpInterface.importConfig(IMPORTED)).rejects.toBe(startupError);

  expect(attempts).toBe(2);
  expect(fs.writeFile).toHaveBeenLastCalledWith(
    '/etc/wireguard/warp0.conf',
    'previous config',
    { mode: 0o600 }
  );
  expect(warpUpdate).not.toHaveBeenCalled();
  expect(interfaceUpdate).not.toHaveBeenCalled();
});

test('tests an imported config in WAN mode without routing client traffic through WARP', async () => {
  const { interfaceUpdate, warpUpdate } = stubWarp();
  const exec = vi.fn(async (command: string) =>
    command.includes('latest-handshakes') ? HANDSHAKES : ''
  );
  vi.stubGlobal('exec', exec);

  await WarpInterface.importConfig(IMPORTED);

  const probe = String(vi.mocked(fs.writeFile).mock.calls[0]?.[1]);
  expect(probe).toContain('Table = off');
  expect(probe).toContain('PersistentKeepalive = 1');
  expect(probe).not.toContain('PostUp');
  const commands = exec.mock.calls.map(([command]) => command);
  expect(commands.filter((c) => c === 'wg-quick up warp0')).toHaveLength(1);
  expect(commands.some((c) => c.includes('ip rule add'))).toBe(false);
  expect(commands.at(-1)).toContain('wg-quick down warp0');
  expect(fs.writeFile).toHaveBeenLastCalledWith(
    '/etc/wireguard/warp0.conf',
    'previous config',
    { mode: 0o600 }
  );
  expect(warpUpdate).toHaveBeenCalledExactlyOnceWith(IMPORTED);
  expect(interfaceUpdate).not.toHaveBeenCalled();
});

test('keeps the stored config when an import in WAN mode never completes a handshake', async () => {
  vi.useFakeTimers();
  const { interfaceUpdate, warpUpdate } = stubWarp();
  const exec = vi.fn(async (_command: string) => '');
  vi.stubGlobal('exec', exec);

  const importing = expect(
    WarpInterface.importConfig(IMPORTED)
  ).rejects.toThrow('WARP handshake failed');
  await vi.runAllTimersAsync();
  await importing;

  expect(exec.mock.calls.at(-1)?.[0]).toContain('wg-quick down warp0');
  expect(
    exec.mock.calls.filter(([command]) => command === ROTATE_PORT)
  ).toHaveLength(4);
  expect(fs.writeFile).toHaveBeenLastCalledWith(
    '/etc/wireguard/warp0.conf',
    'previous config',
    { mode: 0o600 }
  );
  expect(warpUpdate).not.toHaveBeenCalled();
  expect(interfaceUpdate).not.toHaveBeenCalled();
});

test('makes WARP masquerading idempotent across repeated starts', () => {
  const config = WarpInterface.buildConfig(
    {
      privateKey: 'key',
      peerPublicKey: 'peer',
      endpoint: 'example.com:2408',
      addressV4: '172.16.0.2',
      addressV6: 'fd01::2',
      mtu: 1280,
      presharedKey: '',
      persistentKeepalive: 25,
    } as Parameters<typeof WarpInterface.buildConfig>[0],
    { name: 'wg0', ipv4Cidr: '10.0.0.0/24', ipv6Cidr: 'fd00::/64' },
    true
  );
  const postUp =
    /^PostUp = (.+)$/m
      .exec(config)?.[1]
      ?.split(';')
      .map((command) => command.trim())
      .filter(Boolean) ?? [];

  for (const [index, command] of postUp.entries()) {
    if (!command.includes(' -A POSTROUTING ')) continue;
    expect(postUp[index - 1]).toBe(
      `${command.replace(' -A ', ' -D ')} 2>/dev/null || true`
    );
  }
  expect(postUp.filter((command) => command.includes(' -A '))).toHaveLength(4);
});

test('moves the tunnel to a new source port until WARP answers the handshake', async () => {
  vi.useFakeTimers();
  const { warpUpdate } = stubWarp();
  const start = Date.now();
  const rotatedAt: number[] = [];
  const exec = vi.fn(async (command: string) => {
    if (command === ROTATE_PORT) rotatedAt.push(Date.now() - start);
    return command.includes('latest-handshakes') && rotatedAt.length === 2
      ? HANDSHAKES
      : '';
  });
  vi.stubGlobal('exec', exec);

  const importing = WarpInterface.importConfig(IMPORTED);
  await vi.runAllTimersAsync();
  await importing;

  expect(rotatedAt).toEqual([2500, 7500]);
  expect(warpUpdate).toHaveBeenCalledExactlyOnceWith(IMPORTED);
});
