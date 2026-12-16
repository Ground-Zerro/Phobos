import { lookup } from 'node:dns/promises';
import type { H3Event } from 'h3';
import { parseIp, stringifyIp } from 'ip-bigint';
import { isIP } from 'is-ip';

function normalizeIp(address: string) {
  return stringifyIp(parseIp(address));
}

async function resolveHost(host: string) {
  try {
    const addresses = await lookup(host, { all: true });
    return addresses.map(({ address }) => normalizeIp(address));
  } catch {
    return [];
  }
}

export async function assertHostPointsToServer(event: H3Event, host: string) {
  if (isIP(host)) return;
  const iface = await Database.interfaces.get();
  if (!iface.serverPublicIpV4) return;

  const server = [iface.serverPublicIpV4, iface.serverPublicIpV6]
    .filter((ip): ip is string => !!ip)
    .map(normalizeIp);
  const resolved = await resolveHost(host);
  if (resolved.some((ip) => server.includes(ip))) return;

  const t = await useTranslation(event);
  const params = {
    host,
    resolved: resolved.join(', '),
    server: server.join(', '),
  };
  throw createError({
    statusCode: 400,
    message:
      resolved.length === 0
        ? t('setup.hostUnresolved', params)
        : t('setup.hostElsewhere', params),
  });
}
