import { defineStore } from 'pinia';
import { sha256 } from 'js-sha256';
import type { TypedInternalResponse } from 'nitropack/types';

type WGClientReturn = TypedInternalResponse<
  '/api/client',
  unknown,
  'get'
>[number];

type TransferSeries = { name: string; data: number[] }[];

type ClientRuntime = {
  transferRxHistory: number[];
  transferRxPrevious: number;
  transferRxCurrent: number;
  transferRxSeries: TransferSeries;
  transferTxHistory: number[];
  transferTxPrevious: number;
  transferTxCurrent: number;
  transferTxSeries: TransferSeries;
};

export type LocalClient = WGClientReturn & {
  avatar?: string;
} & Pick<
    ClientRuntime,
    | 'transferRxCurrent'
    | 'transferRxSeries'
    | 'transferTxCurrent'
    | 'transferTxSeries'
  >;

const HISTORY_LENGTH = 50;

function gravatarUrl(name: string): string | undefined {
  if (!name.includes('@') || !name.includes('.')) {
    return undefined;
  }
  return `https://gravatar.com/avatar/${sha256(name.toLowerCase().trim())}.jpg`;
}

function createRuntime(client: WGClientReturn): ClientRuntime {
  return {
    transferRxHistory: Array(HISTORY_LENGTH).fill(0),
    transferRxPrevious: client.transferRx ?? 0,
    transferRxCurrent: 0,
    transferRxSeries: [],
    transferTxHistory: Array(HISTORY_LENGTH).fill(0),
    transferTxPrevious: client.transferTx ?? 0,
    transferTxCurrent: 0,
    transferTxSeries: [],
  };
}

function advance(
  runtime: ClientRuntime,
  client: WGClientReturn,
  updateCharts: boolean
) {
  const rx = client.transferRx ?? 0;
  const tx = client.transferTx ?? 0;
  runtime.transferRxCurrent = Math.max(0, rx - runtime.transferRxPrevious);
  runtime.transferRxPrevious = rx;
  runtime.transferTxCurrent = Math.max(0, tx - runtime.transferTxPrevious);
  runtime.transferTxPrevious = tx;

  if (!updateCharts) {
    return;
  }

  runtime.transferRxHistory.push(runtime.transferRxCurrent);
  runtime.transferRxHistory.shift();
  runtime.transferTxHistory.push(runtime.transferTxCurrent);
  runtime.transferTxHistory.shift();
  runtime.transferRxSeries = [{ name: 'Rx', data: runtime.transferRxHistory }];
  runtime.transferTxSeries = [{ name: 'Tx', data: runtime.transferTxHistory }];
}

export const useClientsStore = defineStore('Clients', () => {
  const globalStore = useGlobalStore();
  const requestFetch = useRequestFetch();
  const clients = ref<null | LocalClient[]>(null);
  const summaryClients = ref<null | LocalClient[]>(null);
  const isSearching = ref(false);
  const runtimes = new Map<number, ClientRuntime>();
  const avatars = new Map<string, string | undefined>();

  const filterQuery = ref<string | undefined>(undefined);
  const hasActiveFilter = computed(() => Boolean(filterQuery.value));

  let activeController: AbortController | null = null;
  let requestSeq = 0;
  let inFlight = false;

  function avatarFor(name: string) {
    if (!avatars.has(name)) {
      avatars.set(name, gravatarUrl(name));
    }
    return avatars.get(name);
  }

  function prune(present: ReadonlySet<number>) {
    for (const id of runtimes.keys()) {
      if (!present.has(id)) {
        runtimes.delete(id);
      }
    }
  }

  function sorted(list: LocalClient[]) {
    return sortByProperty(list, 'name', globalStore.sortClient);
  }

  function toLocalClient(
    client: WGClientReturn,
    updateCharts: boolean,
    shouldAdvance: boolean
  ): LocalClient {
    let runtime = runtimes.get(client.id);
    if (!runtime) {
      runtime = createRuntime(client);
      runtimes.set(client.id, runtime);
    }
    if (shouldAdvance) {
      advance(runtime, client, updateCharts);
    }

    return {
      ...client,
      avatar: avatarFor(client.name),
      transferRxCurrent: runtime.transferRxCurrent,
      transferRxSeries: runtime.transferRxSeries,
      transferTxCurrent: runtime.transferTxCurrent,
      transferTxSeries: runtime.transferTxSeries,
    };
  }

  function isAbortError(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
      return false;
    }
    const err = error as { name?: string; cause?: { name?: string } };
    return err.name === 'AbortError' || err.cause?.name === 'AbortError';
  }

  async function refresh({
    updateCharts = false,
    fromPolling = false,
    skipSummary = false,
  } = {}) {
    // Drop overlapping background ticks instead of canceling active requests
    if (fromPolling && inFlight) {
      return;
    }

    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;
    const seq = ++requestSeq;
    inFlight = true;

    const activeFilter = filterQuery.value;

    try {
      if (activeFilter) {
        const shouldFetchSummary =
          !skipSummary || summaryClients.value === null;
        const [filteredFetched, allFetched] = await Promise.all([
          requestFetch<WGClientReturn[]>('/api/client', {
            method: 'get',
            params: { filter: activeFilter },
            signal: controller.signal,
          }),
          shouldFetchSummary
            ? requestFetch<WGClientReturn[]>('/api/client', {
                method: 'get',
                signal: controller.signal,
              }).catch((err) => {
                if (isAbortError(err)) throw err;
                return null;
              })
            : Promise.resolve(null),
        ]);

        if (seq !== requestSeq) {
          return;
        }

        if (allFetched) {
          const present = new Set<number>();
          const allLocal = allFetched.map((client) => {
            present.add(client.id);
            return toLocalClient(client, updateCharts, true);
          });
          prune(present);
          summaryClients.value = allLocal;
        }

        const shouldAdvanceFiltered = !allFetched && !skipSummary;
        const transformed = filteredFetched.map((client) =>
          toLocalClient(client, updateCharts, shouldAdvanceFiltered)
        );
        clients.value = sorted(transformed);
        return;
      }

      const fetched = await requestFetch<WGClientReturn[]>('/api/client', {
        method: 'get',
        signal: controller.signal,
      });

      if (seq !== requestSeq) {
        return;
      }

      const present = new Set<number>();
      const transformed = fetched.map((client) => {
        present.add(client.id);
        return toLocalClient(client, updateCharts, true);
      });

      prune(present);
      summaryClients.value = transformed;
      clients.value = sorted(transformed);
    } catch (error) {
      if (!controller.signal.aborted && !isAbortError(error)) {
        throw error;
      }
    } finally {
      if (seq === requestSeq) {
        inFlight = false;
        isSearching.value = false;
        if (activeController === controller) {
          activeController = null;
        }
      }
    }
  }

  function resort() {
    if (clients.value) {
      clients.value = sorted([...clients.value]);
    }
  }

  function setSearchQuery(filter: string) {
    const normalized = filter.trim() || undefined;
    if (normalized === filterQuery.value) {
      return;
    }
    filterQuery.value = normalized;
    isSearching.value = true;
    refresh({
      updateCharts: globalStore.uiShowCharts,
      skipSummary: Boolean(normalized),
    }).catch(console.error);
  }

  function cancelPending() {
    requestSeq++;
    activeController?.abort();
    activeController = null;
    inFlight = false;
  }

  return {
    clients,
    summaryClients,
    hasActiveFilter,
    isSearching,
    refresh,
    resort,
    setSearchQuery,
    cancelPending,
  };
});
