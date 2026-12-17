import { readdir, readFile } from 'node:fs/promises';

import { execFile } from './cmd';

const SNAPSHOT_TTL_MS = 500;

export const SOCKS5_STATS_DIR = '/run/wg-obfuscator';

const SOCKS5_STATS_FILE_RE = /^socks5-(\d+)\.stats$/;

export function socks5StatsPath(presetId: number): string {
  return `${SOCKS5_STATS_DIR}/socks5-${presetId}.stats`;
}

export function socks5StatsKey(presetId: number, login: string): string {
  return `${presetId}:${login}`;
}

export type PeerRuntime = {
  endpoint: string | null;
  latestHandshakeAt: Date | null;
  transferRx: number;
  transferTx: number;
};

export type Socks5ClientStats = {
  upBytes: number;
  downBytes: number;
  conns: number;
  idleMs: number;
};

export type RuntimeSnapshot = {
  takenAt: number;
  peers: ReadonlyMap<string, PeerRuntime>;
  socks5: ReadonlyMap<string, Socks5ClientStats>;
};

function parseWgDump(raw: string): Map<string, PeerRuntime> {
  const peers = new Map<string, PeerRuntime>();
  const lines = raw.split('\n');
  for (let i = 1; i < lines.length; i++) {
    const fields = lines[i]!.split('\t');
    if (fields.length < 7) continue;
    const handshake = fields[4]!;
    peers.set(fields[0]!, {
      endpoint: fields[2] === '(none)' ? null : fields[2]!,
      latestHandshakeAt:
        handshake === '0' ? null : new Date(Number(handshake) * 1000),
      transferRx: Number(fields[5]),
      transferTx: Number(fields[6]),
    });
  }
  return peers;
}

function parseSocks5Stats(
  presetId: number,
  content: string,
  target = new Map<string, Socks5ClientStats>()
): Map<string, Socks5ClientStats> {
  for (const line of content.split('\n')) {
    const [login, up, down, conns, idle] = line.split(' ');
    if (!login || idle === undefined) continue;
    target.set(socks5StatsKey(presetId, login), {
      upBytes: Number(up),
      downBytes: Number(down),
      conns: Number(conns),
      idleMs: Number(idle),
    });
  }
  return target;
}

async function readPeers(interfaceName: string) {
  const raw = await execFile('wg', ['show', interfaceName, 'dump'], {
    log: false,
  });
  return parseWgDump(raw);
}

async function readSocks5Stats(
  dir = SOCKS5_STATS_DIR
): Promise<Map<string, Socks5ClientStats>> {
  const stats = new Map<string, Socks5ClientStats>();
  const files = await readdir(dir).catch(() => [] as string[]);
  const entries = files
    .map((file) => {
      const match = file.match(SOCKS5_STATS_FILE_RE);
      return match ? { file, presetId: Number(match[1]) } : null;
    })
    .filter(
      (entry): entry is { file: string; presetId: number } => entry !== null
    );

  const contents = await Promise.all(
    entries.map(async ({ file, presetId }) => ({
      presetId,
      content: await readFile(`${dir}/${file}`, 'utf8').catch(() => ''),
    }))
  );
  for (const { presetId, content } of contents) {
    parseSocks5Stats(presetId, content, stats);
  }
  return stats;
}

class RuntimeStatsService {
  #snapshot: RuntimeSnapshot | null = null;
  #takenAt = 0;
  #pending: Promise<RuntimeSnapshot> | null = null;

  get(interfaceName: string): Promise<RuntimeSnapshot> {
    if (this.#snapshot && Date.now() - this.#takenAt < SNAPSHOT_TTL_MS) {
      return Promise.resolve(this.#snapshot);
    }
    this.#pending ??= this.#take(interfaceName).finally(() => {
      this.#pending = null;
    });
    return this.#pending;
  }

  async #take(interfaceName: string): Promise<RuntimeSnapshot> {
    const [peers, socks5] = await Promise.all([
      readPeers(interfaceName),
      readSocks5Stats(),
    ]);
    const takenAt = Date.now();
    this.#takenAt = takenAt;
    this.#snapshot = { takenAt, peers, socks5 };
    return this.#snapshot;
  }
}

export const RuntimeStats = new RuntimeStatsService();

export const runtimeStatsTestExports = {
  parseWgDump,
  parseSocks5Stats,
  readSocks5Stats,
};
