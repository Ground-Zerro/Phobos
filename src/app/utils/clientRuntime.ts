export type TransferSeries = { name: string; data: (number | null)[] }[];

export type TransferCounterSample = {
  bytes: number;
  sampledAt: number;
};

export type ClientRuntimeState = {
  seriesKey: string;
  timestampSource: 'server' | 'client';
  lastSnapshotAt: number | null;
  rxSample: TransferCounterSample | null;
  txSample: TransferCounterSample | null;
  transferRxCurrent: number | null;
  transferTxCurrent: number | null;
  transferRxHistory: (number | null)[];
  transferTxHistory: (number | null)[];
  transferRxSeries: TransferSeries;
  transferTxSeries: TransferSeries;
};

export type ClientRuntimeInput = {
  enabled: boolean;
  publicKey?: string | null;
  socks5Login?: string | null;
  transferRx: number | null | undefined;
  transferTx: number | null | undefined;
  runtimeSampledAt?: number | null;
  preset: {
    id: number;
    mode: 'WIREGUARD' | 'SOCKS5';
  };
};

export type ClientFilterTarget = {
  name: string;
  ipv4Address: string;
  ipv6Address: string;
};

export type SessionScopeUser = {
  id: number;
  username?: string | null;
  role?: unknown;
};

export const TRANSFER_HISTORY_LENGTH = 50;

const SQL_LIKE_ANY = -1;
const SQL_LIKE_SINGLE = -2;

export type CompiledSqlLikePattern = {
  readonly tokens: Int32Array;
  readonly matchAll: boolean;
};

function foldAsciiCodePoint(cp: number): number {
  return cp >= 0x41 && cp <= 0x5a ? cp + 0x20 : cp;
}

function isValidCounter(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isValidTimestamp(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function sessionScopeKey(
  user: SessionScopeUser | null | undefined
): string | null {
  if (!user) {
    return null;
  }
  const role =
    user.role === null || user.role === undefined ? '' : String(user.role);
  return `${user.id}:${user.username ?? ''}:${role}`;
}

export function clientSeriesKey(client: ClientRuntimeInput): string {
  const identity =
    client.preset.mode === 'SOCKS5'
      ? `preset:${client.preset.id}:${client.socks5Login ?? ''}`
      : (client.publicKey ?? `preset:${client.preset.id}`);
  return `${client.preset.mode}:${identity}:${client.enabled ? '1' : '0'}`;
}

export function computeCounterRate(
  previousSample: TransferCounterSample | null,
  previousRate: number | null,
  rawValue: number | null | undefined,
  sampledAt: number
): { sample: TransferCounterSample | null; rate: number | null } {
  if (!isValidCounter(rawValue)) {
    return { sample: previousSample, rate: null };
  }

  if (!previousSample || rawValue < previousSample.bytes) {
    return {
      sample: { bytes: rawValue, sampledAt },
      rate: 0,
    };
  }

  const elapsedMs = sampledAt - previousSample.sampledAt;
  if (elapsedMs <= 0) {
    return {
      sample: previousSample,
      rate: previousRate ?? 0,
    };
  }

  const deltaBytes = rawValue - previousSample.bytes;
  const rate = Math.round((deltaBytes * 1000) / elapsedMs);
  return {
    sample: { bytes: rawValue, sampledAt },
    rate,
  };
}

export function createClientRuntime(
  client: ClientRuntimeInput,
  sampledAt: number,
  updateCharts = false,
  timestampSource: 'server' | 'client' = 'client',
  lastSnapshotAt: number | null = null
): ClientRuntimeState {
  const rxSample = isValidCounter(client.transferRx)
    ? { bytes: client.transferRx, sampledAt }
    : null;
  const txSample = isValidCounter(client.transferTx)
    ? { bytes: client.transferTx, sampledAt }
    : null;
  const transferRxCurrent = rxSample ? 0 : null;
  const transferTxCurrent = txSample ? 0 : null;

  const transferRxHistory: (number | null)[] = Array(
    TRANSFER_HISTORY_LENGTH
  ).fill(0);
  const transferTxHistory: (number | null)[] = Array(
    TRANSFER_HISTORY_LENGTH
  ).fill(0);

  if (updateCharts) {
    transferRxHistory[TRANSFER_HISTORY_LENGTH - 1] = transferRxCurrent;
    transferTxHistory[TRANSFER_HISTORY_LENGTH - 1] = transferTxCurrent;
  }

  return {
    seriesKey: clientSeriesKey(client),
    timestampSource,
    lastSnapshotAt,
    rxSample,
    txSample,
    transferRxCurrent,
    transferTxCurrent,
    transferRxHistory,
    transferTxHistory,
    transferRxSeries: updateCharts
      ? [{ name: 'Rx', data: [...transferRxHistory] }]
      : [],
    transferTxSeries: updateCharts
      ? [{ name: 'Tx', data: [...transferTxHistory] }]
      : [],
  };
}

export function advanceClientRuntime(
  existing: ClientRuntimeState | undefined,
  client: ClientRuntimeInput,
  fallbackSampledAt: number,
  updateCharts: boolean
): ClientRuntimeState {
  const key = clientSeriesKey(client);
  const serverSampledAt = isValidTimestamp(client.runtimeSampledAt)
    ? client.runtimeSampledAt
    : null;
  const nextSource: 'server' | 'client' =
    serverSampledAt !== null ? 'server' : 'client';
  const sampledAt = serverSampledAt ?? fallbackSampledAt;

  if (
    !existing ||
    existing.seriesKey !== key ||
    existing.timestampSource !== nextSource
  ) {
    return createClientRuntime(
      client,
      sampledAt,
      updateCharts,
      nextSource,
      serverSampledAt
    );
  }

  // Repeated cached (or older) server snapshot: preserve baseline, rate, and chart series.
  if (
    nextSource === 'server' &&
    existing.lastSnapshotAt !== null &&
    serverSampledAt! <= existing.lastSnapshotAt
  ) {
    if (updateCharts && existing.transferRxSeries.length === 0) {
      existing.transferRxSeries = [
        { name: 'Rx', data: [...existing.transferRxHistory] },
      ];
      existing.transferTxSeries = [
        { name: 'Tx', data: [...existing.transferTxHistory] },
      ];
    }
    return existing;
  }

  const rx = computeCounterRate(
    existing.rxSample,
    existing.transferRxCurrent,
    client.transferRx,
    sampledAt
  );
  const tx = computeCounterRate(
    existing.txSample,
    existing.transferTxCurrent,
    client.transferTx,
    sampledAt
  );

  existing.lastSnapshotAt = serverSampledAt;
  existing.rxSample = rx.sample;
  existing.transferRxCurrent = rx.rate;
  existing.txSample = tx.sample;
  existing.transferTxCurrent = tx.rate;

  if (updateCharts) {
    existing.transferRxHistory.push(rx.rate);
    existing.transferRxHistory.shift();
    existing.transferTxHistory.push(tx.rate);
    existing.transferTxHistory.shift();
    existing.transferRxSeries = [
      { name: 'Rx', data: [...existing.transferRxHistory] },
    ];
    existing.transferTxSeries = [
      { name: 'Tx', data: [...existing.transferTxHistory] },
    ];
  }

  return existing;
}

export function compileSqlLikePattern(
  rawQuery: string
): CompiledSqlLikePattern | null {
  const query = rawQuery.trim();
  if (!query) {
    return null;
  }

  // Upstream SQL LIKE matches `%${query}%` over Unicode code points with
  // ASCII-only case folding. Collapse adjacent `%` into a single wildcard.
  const tokens: number[] = [SQL_LIKE_ANY];
  for (let i = 0; i < query.length; ) {
    const cp = query.codePointAt(i)!;
    i += cp > 0xffff ? 2 : 1;
    if (cp === 0x25) {
      if (tokens[tokens.length - 1] !== SQL_LIKE_ANY) {
        tokens.push(SQL_LIKE_ANY);
      }
    } else if (cp === 0x5f) {
      tokens.push(SQL_LIKE_SINGLE);
    } else {
      tokens.push(foldAsciiCodePoint(cp));
    }
  }
  if (tokens[tokens.length - 1] !== SQL_LIKE_ANY) {
    tokens.push(SQL_LIKE_ANY);
  }

  const compiled = Int32Array.from(tokens);
  return {
    tokens: compiled,
    matchAll: compiled.length === 1 && compiled[0] === SQL_LIKE_ANY,
  };
}

export function matchSqlLike(
  value: string,
  pattern: CompiledSqlLikePattern
): boolean {
  if (pattern.matchAll) {
    return true;
  }

  const { tokens } = pattern;
  const m = tokens.length;
  const endsWithAny = tokens[m - 1] === SQL_LIKE_ANY;
  // Two-row DP: O(n * m) time and O(m) auxiliary space, zero backtracking.
  let prev = new Uint8Array(m + 1);
  let curr = new Uint8Array(m + 1);

  prev[0] = 1;
  for (let j = 1; j <= m; j++) {
    prev[j] = tokens[j - 1] === SQL_LIKE_ANY ? prev[j - 1]! : 0;
  }

  for (let i = 0; i < value.length; ) {
    const cp = value.codePointAt(i)!;
    i += cp > 0xffff ? 2 : 1;
    const folded = foldAsciiCodePoint(cp);

    curr[0] = 0;
    for (let j = 1; j <= m; j++) {
      const tok = tokens[j - 1]!;
      if (tok === SQL_LIKE_ANY) {
        curr[j] = (curr[j - 1]! | prev[j]!) & 1;
      } else if (tok === SQL_LIKE_SINGLE || tok === folded) {
        curr[j] = prev[j - 1]!;
      } else {
        curr[j] = 0;
      }
    }

    const swap = prev;
    prev = curr;
    curr = swap;

    if (endsWithAny && prev[m] === 1) {
      return true;
    }
  }

  return prev[m] === 1;
}

export function matchesClientFilter(
  client: ClientFilterTarget,
  query: string | CompiledSqlLikePattern | null
): boolean {
  const compiled =
    typeof query === 'string' ? compileSqlLikePattern(query) : query;
  if (!compiled) {
    return true;
  }
  return (
    matchSqlLike(client.name, compiled) ||
    matchSqlLike(client.ipv4Address, compiled) ||
    matchSqlLike(client.ipv6Address, compiled)
  );
}

export function extractHttpStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') {
    return null;
  }
  const err = error as {
    statusCode?: unknown;
    status?: unknown;
    response?: { status?: unknown };
  };
  const candidate = err.statusCode ?? err.status ?? err.response?.status;
  return typeof candidate === 'number' && Number.isFinite(candidate)
    ? candidate
    : null;
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { name?: string; cause?: { name?: string } };
  return err.name === 'AbortError' || err.cause?.name === 'AbortError';
}
