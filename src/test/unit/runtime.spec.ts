import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  runtimeStatsTestExports,
  socks5StatsKey,
} from '../../server/utils/RuntimeStats';
import {
  buildClientFullConfig,
  buildRouterWireguardObfConf,
} from '../../server/utils/clientConfig';

const { parseWgDump, readSocks5Stats } = runtimeStatsTestExports;

describe('parseWgDump', () => {
  const dump = [
    'privkey\tpubkey\t51820\toff',
    'peerA=\tpsk\t127.0.0.1:40000\t10.8.0.2/32\t1700000000\t100\t200\toff',
    'peerB=\tpsk\t(none)\t10.8.0.3/32\t0\t0\t0\toff',
  ].join('\n');

  test('skips the interface line and keys peers by public key', () => {
    const peers = parseWgDump(dump);
    expect([...peers.keys()]).toEqual(['peerA=', 'peerB=']);
  });

  test('maps endpoint, handshake and transfer counters', () => {
    const peers = parseWgDump(dump);
    expect(peers.get('peerA=')).toEqual({
      endpoint: '127.0.0.1:40000',
      latestHandshakeAt: new Date(1700000000 * 1000),
      transferRx: 100,
      transferTx: 200,
    });
    expect(peers.get('peerB=')).toEqual({
      endpoint: null,
      latestHandshakeAt: null,
      transferRx: 0,
      transferTx: 0,
    });
  });

  test('tolerates an empty dump', () => {
    expect(parseWgDump('').size).toBe(0);
  });
});

describe('readSocks5Stats (F2 preset scoping)', () => {
  test('isolates counters by preset ID even when the same socks5Login appears in multiple stats files', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'phobos-s5-stats-'));
    try {
      await writeFile(join(dir, 'socks5-1.stats'), 'shared01 100 1000 1 0\n');
      await writeFile(
        join(dir, 'socks5-2.stats'),
        'shared01 500 7000 0 2500\n'
      );
      await writeFile(join(dir, 'unrelated.stats'), 'shared01 999 9999 0 0\n');

      const stats = await readSocks5Stats(dir);
      expect(stats.get(socks5StatsKey(1, 'shared01'))).toEqual({
        upBytes: 100,
        downBytes: 1000,
        conns: 1,
        idleMs: 0,
      });
      expect(stats.get(socks5StatsKey(2, 'shared01'))).toEqual({
        upBytes: 500,
        downBytes: 7000,
        conns: 0,
        idleMs: 2500,
      });
      expect(stats.get(socks5StatsKey(3, 'shared01'))).toBeUndefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('buildClientFullConfig', () => {
  const iface = {
    publicKey: 'serverPub=',
    serverPublicDomain: null,
    serverPublicIpV4: '203.0.113.5',
  } as never;
  const userConfig = {
    defaultDns: ['1.1.1.1'],
    defaultAllowedIps: ['0.0.0.0/0'],
  } as never;
  const client = {
    id: 3,
    privateKey: 'clientPriv=',
    preSharedKey: 'psk=',
    ipv4Address: '10.8.0.3',
    ipv6Address: 'fdcc::3',
    mtu: 1420,
    dns: null,
    allowedIps: null,
    persistentKeepalive: 25,
    preUp: '',
    postUp: '',
    preDown: '',
    postDown: '',
  } as never;
  const basePreset = {
    extPort: 51822,
    key: 'k',
    masking: 'MEDIA',
    obfuscateBytes: 0,
    dummy: 40,
    verbose: 'error',
    clientWgLocalPort: 14000,
    clientLocalPort: 1080,
    mediaSsrc: null,
  };

  test('WireGuard preset: WG config pointing to the preset local port plus obfuscator instance', () => {
    const config = buildClientFullConfig({
      iface,
      userConfig,
      client,
      preset: { ...basePreset, mode: 'WIREGUARD' } as never,
      enableIpv6: false,
      socks5Credentials: null,
    });
    expect(config).toContain('Endpoint = 127.0.0.1:14000');
    expect(config).toContain('Address = 10.8.0.3/32\n');
    expect(config).toContain(
      '[instance]\nsource-if = 127.0.0.1\nsource-lport = 14000'
    );
    expect(config).toContain('target = 203.0.113.5:51822');
    expect(config).toContain('obfuscate-bytes = 16');
    expect(config).not.toContain('in-timeout');
  });

  test('router package config adds the handshake response timeout the app parsers do not accept', () => {
    const config = buildRouterWireguardObfConf(
      { ...basePreset, mode: 'WIREGUARD' } as never,
      iface
    );
    expect(config).toContain('source-lport = 14000');
    expect(config).toContain('in-timeout = 12');
  });

  test('SOCKS5 preset: obfuscator instance plus credentials, no WireGuard sections', () => {
    const config = buildClientFullConfig({
      iface,
      userConfig,
      client,
      preset: { ...basePreset, mode: 'SOCKS5', mediaSsrc: 42 } as never,
      enableIpv6: true,
      socks5Credentials: { login: 'abcde', password: 'fghij' },
    });
    expect(config).not.toContain('[Interface]');
    expect(config).toContain('mode = socks5\nrole = client');
    expect(config).toContain('media-ssrc = 42');
    expect(config.endsWith('[socks5]\nlogin = abcde\npassword = fghij\n')).toBe(
      true
    );
  });

  test('SOCKS5 preset without credentials is rejected', () => {
    expect(() =>
      buildClientFullConfig({
        iface,
        userConfig,
        client,
        preset: { ...basePreset, mode: 'SOCKS5' } as never,
        enableIpv6: true,
        socks5Credentials: null,
      })
    ).toThrow();
  });
});
