export type TransferSeries = { name: string; data: (number | null)[] }[];

export type TransferCounterSample = {
  bytes: number;
  sampledAt: number;
};

export type ClientRuntimeState = {
  seriesKey: string;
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

export const TRANSFER_HISTORY_LENGTH = 50;

function isValidCounter(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function clientSeriesKey(client: ClientRuntimeInput): string {
  const identity =
    client.preset.mode === 'SOCKS5'
      ? (client.socks5Login ?? `preset:${client.preset.id}`)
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
  updateCharts = false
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
  sampledAt: number,
  updateCharts: boolean
): ClientRuntimeState {
  const key = clientSeriesKey(client);
  if (!existing || existing.seriesKey !== key) {
    return createClientRuntime(client, sampledAt, updateCharts);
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

export function matchesClientFilter(
  client: ClientFilterTarget,
  rawQuery: string
): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return true;
  }
  return (
    client.name.toLowerCase().includes(query) ||
    client.ipv4Address.toLowerCase().includes(query) ||
    client.ipv6Address.toLowerCase().includes(query)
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
