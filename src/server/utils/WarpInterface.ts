import fs from 'node:fs/promises';
import { warpApi } from '../phobos/warp/client';
import { createLogger } from './logger';

import { joinShell, renderIni, type IniEntries } from './template';
import { WG_QUICK_TIMEOUT_MS } from './wgHelper';
import type { InterfaceType } from '#db/repositories/interface/types';
import type { WarpManualType, WarpType } from '#db/repositories/warp/types';

const WARP_DEBUG = createLogger('Warp');

const WARP_INTERFACE = 'warp0';
const WARP_TABLE = 200;
export const WARP_FWMARK = 9224;
const WARP_CONFIG_PATH = `/etc/wireguard/${WARP_INTERFACE}.conf`;
const WIREGUARD_REKEY_TIMEOUT_MS = 5000;
const HANDSHAKE_SOURCE_PORTS = 5;
const HANDSHAKE_POLL_MS = 500;
const WARP_ONLINE_FLOOR_S = 135;
const CONNECTIVITY_TIMEOUT_S = 5;
const CONNECTIVITY_PROBE_URL = 'http://cp.cloudflare.com/generate_204';
const PROBE_KEEPALIVE_S = 1;

class WarpHandshakeError extends Error {
  constructor() {
    super(
      'WARP handshake failed: the endpoint did not answer over WireGuard (blocked on the network path or not served by Cloudflare for this network)'
    );
  }
}

export async function attemptWarpRollback(
  step: string,
  restore: () => Promise<unknown>
): Promise<void> {
  try {
    await restore();
  } catch (error) {
    console.warn(`WARP rollback failed (${step}):`, error);
  }
}

function warpAddress(warp: WarpType, enableIpv6: boolean) {
  return (
    `${warp.addressV4}/32` +
    (enableIpv6 && warp.addressV6 ? `, ${warp.addressV6}/128` : '')
  );
}

function warpIdentity(warp: WarpType, enableIpv6: boolean): IniEntries {
  return [
    ['PrivateKey', warp.privateKey],
    ['Address', warpAddress(warp, enableIpv6)],
    ['MTU', warp.mtu],
  ];
}

function warpPeer(warp: WarpType, enableIpv6: boolean): IniEntries {
  return [
    ['PublicKey', warp.peerPublicKey],
    ['PresharedKey', warp.presharedKey || null],
    ['Endpoint', warp.endpoint],
    ['AllowedIPs', `0.0.0.0/0${enableIpv6 ? ', ::/0' : ''}`],
    ['PersistentKeepalive', warp.persistentKeepalive],
  ];
}

function warpPostDown(
  {
    name,
    ipv4Cidr,
    ipv6Cidr,
  }: Pick<InterfaceType, 'name' | 'ipv4Cidr' | 'ipv6Cidr'>,
  enableIpv6: boolean
): string {
  return joinShell([
    `ip rule del from ${ipv4Cidr} lookup ${WARP_TABLE} 2>/dev/null || true`,
    `ip route del ${ipv4Cidr} dev ${name} table ${WARP_TABLE} 2>/dev/null || true`,
    `iptables -t nat -D POSTROUTING -s ${ipv4Cidr} -o %i -j MASQUERADE 2>/dev/null || true`,
    `ip rule del fwmark ${WARP_FWMARK} lookup ${WARP_TABLE} 2>/dev/null || true`,
    `iptables -t nat -D POSTROUTING -m mark --mark ${WARP_FWMARK} -o %i -j MASQUERADE 2>/dev/null || true`,
    ...(enableIpv6
      ? [
          `ip -6 rule del from ${ipv6Cidr} lookup ${WARP_TABLE} 2>/dev/null || true`,
          `ip -6 route del ${ipv6Cidr} dev ${name} table ${WARP_TABLE} 2>/dev/null || true`,
          `ip6tables -t nat -D POSTROUTING -s ${ipv6Cidr} -o %i -j MASQUERADE 2>/dev/null || true`,
          `ip -6 rule del fwmark ${WARP_FWMARK} lookup ${WARP_TABLE} 2>/dev/null || true`,
          `ip6tables -t nat -D POSTROUTING -m mark --mark ${WARP_FWMARK} -o %i -j MASQUERADE 2>/dev/null || true`,
        ]
      : []),
  ]);
}

class WarpInterfaceService {
  buildConfig(
    warp: WarpType,
    wgInterface: Pick<InterfaceType, 'name' | 'ipv4Cidr' | 'ipv6Cidr'>,
    enableIpv6: boolean
  ): string {
    const { name, ipv4Cidr, ipv6Cidr } = wgInterface;
    const postUp = joinShell([
      `ip route replace ${ipv4Cidr} dev ${name} table ${WARP_TABLE}`,
      `ip rule del from ${ipv4Cidr} lookup ${WARP_TABLE} 2>/dev/null || true`,
      `ip rule add from ${ipv4Cidr} lookup ${WARP_TABLE}`,
      `iptables -t nat -D POSTROUTING -s ${ipv4Cidr} -o %i -j MASQUERADE 2>/dev/null || true`,
      `iptables -t nat -A POSTROUTING -s ${ipv4Cidr} -o %i -j MASQUERADE`,
      `ip rule del fwmark ${WARP_FWMARK} lookup ${WARP_TABLE} 2>/dev/null || true`,
      `ip rule add fwmark ${WARP_FWMARK} lookup ${WARP_TABLE}`,
      `iptables -t nat -D POSTROUTING -m mark --mark ${WARP_FWMARK} -o %i -j MASQUERADE 2>/dev/null || true`,
      `iptables -t nat -A POSTROUTING -m mark --mark ${WARP_FWMARK} -o %i -j MASQUERADE`,
      ...(enableIpv6
        ? [
            `ip -6 route replace ${ipv6Cidr} dev ${name} table ${WARP_TABLE}`,
            `ip -6 rule del from ${ipv6Cidr} lookup ${WARP_TABLE} 2>/dev/null || true`,
            `ip -6 rule add from ${ipv6Cidr} lookup ${WARP_TABLE}`,
            `ip6tables -t nat -D POSTROUTING -s ${ipv6Cidr} -o %i -j MASQUERADE 2>/dev/null || true`,
            `ip6tables -t nat -A POSTROUTING -s ${ipv6Cidr} -o %i -j MASQUERADE`,
            `ip -6 rule del fwmark ${WARP_FWMARK} lookup ${WARP_TABLE} 2>/dev/null || true`,
            `ip -6 rule add fwmark ${WARP_FWMARK} lookup ${WARP_TABLE}`,
            `ip6tables -t nat -D POSTROUTING -m mark --mark ${WARP_FWMARK} -o %i -j MASQUERADE 2>/dev/null || true`,
            `ip6tables -t nat -A POSTROUTING -m mark --mark ${WARP_FWMARK} -o %i -j MASQUERADE`,
          ]
        : []),
    ]);

    const postDown = warpPostDown(wgInterface, enableIpv6);

    return renderIni([
      [
        'Interface',
        [
          ...warpIdentity(warp, enableIpv6),
          ['Table', WARP_TABLE],
          ['PostUp', postUp],
          ['PostDown', postDown],
        ],
      ],
      ['Peer', warpPeer(warp, enableIpv6)],
    ]);
  }

  buildProbeConfig(warp: WarpType, enableIpv6: boolean): string {
    return renderIni([
      ['Interface', [...warpIdentity(warp, enableIpv6), ['Table', 'off']]],
      [
        'Peer',
        warpPeer(
          { ...warp, persistentKeepalive: PROBE_KEEPALIVE_S },
          enableIpv6
        ),
      ],
    ]);
  }

  buildUserConfig(warp: WarpType, enableIpv6: boolean): string {
    return renderIni([
      [
        'Interface',
        [...warpIdentity(warp, enableIpv6), ['DNS', warp.dns || null]],
      ],
      ['Peer', warpPeer(warp, enableIpv6)],
    ]);
  }

  async #up() {
    await exec(`wg-quick up ${WARP_INTERFACE}`, {
      timeoutMs: WG_QUICK_TIMEOUT_MS,
    });
  }

  async #establish() {
    await this.#up();
    if (!(await this.#awaitHandshake())) throw new WarpHandshakeError();
  }

  async #awaitHandshake(): Promise<boolean> {
    for (let port = 0; port < HANDSHAKE_SOURCE_PORTS; port += 1) {
      if (port > 0) {
        await exec(`wg set ${WARP_INTERFACE} listen-port 0`);
      }
      const windowMs =
        port === 0
          ? WIREGUARD_REKEY_TIMEOUT_MS / 2
          : WIREGUARD_REKEY_TIMEOUT_MS;
      if (await this.#handshakeWithin(windowMs)) return true;
    }
    return false;
  }

  async #handshakeWithin(windowMs: number): Promise<boolean> {
    const deadline = Date.now() + windowMs;
    while ((await this.#latestHandshakeTs()) <= 0) {
      if (Date.now() >= deadline) return false;
      await new Promise((resolve) => setTimeout(resolve, HANDSHAKE_POLL_MS));
    }
    return true;
  }

  async #down() {
    await exec(
      `if ip link show dev ${WARP_INTERFACE} >/dev/null 2>&1; then if [ -f ${WARP_CONFIG_PATH} ]; then wg-quick down ${WARP_INTERFACE}; else ip link del dev ${WARP_INTERFACE}; fi; fi`,
      { timeoutMs: WG_QUICK_TIMEOUT_MS }
    );
  }

  async #activate(
    warp: WarpType,
    wgInterface: InterfaceType,
    restoreTunnel: boolean,
    commit?: () => Promise<unknown>
  ) {
    const enableIpv6 = !WG_ENV.DISABLE_IPV6;
    const config = this.buildConfig(warp, wgInterface, enableIpv6);
    const previous = await this.#readConfig();

    try {
      await this.#down();
      await fs.writeFile(WARP_CONFIG_PATH, config, { mode: 0o600 });
      await this.#establish();
      await commit?.();
    } catch (error) {
      await attemptWarpRollback('bring tunnel down', () => this.#down());
      await attemptWarpRollback('remove routing rules', () =>
        exec(
          warpPostDown(wgInterface, enableIpv6).replaceAll('%i', WARP_INTERFACE)
        )
      );
      await attemptWarpRollback('restore configuration', async () => {
        await this.#restoreConfig(previous);
        if (restoreTunnel && previous !== null) await this.#up();
      });
      throw error;
    }
  }

  async #probe(warp: WarpType) {
    const previous = await this.#readConfig();
    await this.#down();
    await fs.writeFile(
      WARP_CONFIG_PATH,
      this.buildProbeConfig(warp, !WG_ENV.DISABLE_IPV6),
      { mode: 0o600 }
    );
    try {
      await this.#establish();
    } finally {
      await attemptWarpRollback('bring probe tunnel down', () => this.#down());
      await attemptWarpRollback('restore configuration', () =>
        this.#restoreConfig(previous)
      );
    }
  }

  #readConfig(): Promise<string | null> {
    return fs
      .readFile(WARP_CONFIG_PATH, 'utf8')
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      });
  }

  async #restoreConfig(previous: string | null) {
    if (previous === null) {
      await fs.rm(WARP_CONFIG_PATH, { force: true });
    } else {
      await fs.writeFile(WARP_CONFIG_PATH, previous, { mode: 0o600 });
    }
  }

  async #latestHandshakeTs(): Promise<number> {
    const out = await exec(`wg show ${WARP_INTERFACE} latest-handshakes`, {
      log: false,
    }).catch(() => '');

    return out
      .trim()
      .split('\n')
      .filter(Boolean)
      .reduce((max, line) => {
        const ts = Number.parseInt(line.split('\t')[1] ?? '0', 10);
        return ts > max ? ts : max;
      }, 0);
  }

  async status(): Promise<{ online: boolean; lastHandshakeAt: string | null }> {
    const wgInterface = await Database.interfaces.get();
    if (wgInterface.egressMode !== 'warp' || !wgInterface.enabled) {
      return { online: false, lastHandshakeAt: null };
    }

    const ts = await this.#latestHandshakeTs();
    if (ts <= 0) {
      return { online: false, lastHandshakeAt: null };
    }

    const warp = await Database.warp.get();
    const stalenessMs =
      Math.max(warp.persistentKeepalive * 3, WARP_ONLINE_FLOOR_S) * 1000;
    const ageMs = Date.now() - ts * 1000;

    return {
      online: ageMs < stalenessMs,
      lastHandshakeAt: new Date(ts * 1000).toISOString(),
    };
  }

  async connectivityCheck(): Promise<boolean> {
    const code = await exec(
      `curl --interface ${WARP_INTERFACE} -s -o /dev/null -w '%{http_code}' --max-time ${CONNECTIVITY_TIMEOUT_S} ${CONNECTIVITY_PROBE_URL}`,
      { log: false }
    ).catch(() => '');

    return code.trim() === '204' || code.trim() === '200';
  }

  async enable() {
    if (!(await Database.warp.isRegistered())) {
      throw new Error('WARP is not registered');
    }

    const [warp, wgInterface] = await Promise.all([
      Database.warp.get(),
      Database.interfaces.get(),
    ]);
    try {
      await this.#activate(warp, wgInterface, false);
    } catch (error) {
      if (error instanceof WarpHandshakeError) {
        await attemptWarpRollback('restore WAN mode', () =>
          Database.interfaces.update({ egressMode: 'wan' })
        );
      }
      throw error;
    }

    WARP_DEBUG('WARP interface is up and healthy');
  }

  async disable() {
    await this.#down();
    WARP_DEBUG('WARP interface is down');
  }

  async reapply() {
    const wgInterface = await Database.interfaces.get();
    if (wgInterface.egressMode === 'warp' && wgInterface.enabled) {
      await this.enable();
    }
  }

  async register(): Promise<void> {
    const privateKey = await wg.generatePrivateKey();
    const publicKey = await wg.getPublicKey(privateKey);
    const registration = await warpApi.register(privateKey, publicKey);
    await Database.warp.update(registration);
    await this.reapply();
  }

  async changeIp(): Promise<void> {
    const previous = await Database.warp.get();
    await this.register();
    if (previous.licenseKey.length >= 26) {
      await this.setLicense(previous.licenseKey).catch((err) => {
        WARP_DEBUG('Failed to re-apply WARP license after IP change:', err);
      });
    }
    await Database.warp.update({ lastUpdateAt: new Date().toISOString() });
  }

  async setLicense(license: string): Promise<void> {
    const warp = await Database.warp.get();
    await warpApi.setLicense(warp.deviceId, warp.accessToken, license);
    await Database.warp.update({ licenseKey: license });
  }

  async remoteConfig(): Promise<unknown> {
    const warp = await Database.warp.get();
    return warpApi.getConfig(warp.deviceId, warp.accessToken);
  }

  async delete(): Promise<void> {
    await this.disable();
    await Database.warp.clear();
    await Database.interfaces.update({ egressMode: 'wan' });
    await fs.rm(WARP_CONFIG_PATH, { force: true });
  }

  async importConfig(data: WarpManualType): Promise<void> {
    const [warpRow, wgInterface] = await Promise.all([
      Database.warp.get(),
      Database.interfaces.get(),
    ]);

    const imported = { ...warpRow, ...data };

    if (wgInterface.egressMode === 'warp' && wgInterface.enabled) {
      await this.#activate(imported, wgInterface, true, () =>
        Database.warp.update(data)
      );
      WARP_DEBUG('WARP config imported and interface is up');
      return;
    }

    await this.#probe(imported);
    await Database.warp.update(data);
    WARP_DEBUG('WARP config imported, egress stays on WAN');
  }

  async Startup() {
    const wgInterface = await Database.interfaces.get();
    if (
      wgInterface.egressMode !== 'warp' ||
      !wgInterface.enabled ||
      !(await Database.warp.isRegistered())
    ) {
      return;
    }

    WARP_DEBUG('Restoring WARP egress on startup...');
    await this.enable().catch((err) => {
      console.warn(`WARNING: failed to restore WARP egress: ${err.message}`);
    });
  }

  async Shutdown() {
    await this.#down().catch((error) => WARP_DEBUG(error));
  }
}

export const WarpInterface = new WarpInterfaceService();
