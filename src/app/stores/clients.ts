import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { sha256 } from 'js-sha256';
import type { TypedInternalResponse } from 'nitropack/types';
import {
  advanceClientRuntime,
  compileSqlLikePattern,
  extractHttpStatus,
  isAbortError,
  matchesClientFilter,
  sessionScopeKey,
  type ClientRuntimeState,
} from '../utils/clientRuntime';
import { toErrorMessage } from '../utils/errors';
import { sortByProperty } from '../utils/math';

export type WGClientReturn = TypedInternalResponse<
  '/api/client',
  unknown,
  'get'
>[number];

export type ClientsLoadStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'stale'
  | 'error';

export type LocalClient = WGClientReturn & {
  avatar?: string;
} & Pick<
    ClientRuntimeState,
    | 'transferRxCurrent'
    | 'transferRxSeries'
    | 'transferTxCurrent'
    | 'transferTxSeries'
  >;

function gravatarUrl(name: string): string | undefined {
  if (!name.includes('@') || !name.includes('.')) {
    return undefined;
  }
  return `https://gravatar.com/avatar/${sha256(name.toLowerCase().trim())}.jpg`;
}

function monotonicNow(): number {
  return typeof performance !== 'undefined' &&
    typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export const useClientsStore = defineStore('Clients', () => {
  const globalStore = useGlobalStore();
  const authStore = useAuthStore();
  const requestFetch = useRequestFetch();

  const allClients = ref<LocalClient[] | null>(null);
  const filterQuery = ref('');
  const status = ref<ClientsLoadStatus>('idle');
  const error = ref<string | null>(null);
  const lastUpdatedAt = ref<number | null>(null);
  const isRefreshing = ref(false);

  const runtimes = new Map<number, ClientRuntimeState>();
  const avatars = new Map<string, string | undefined>();

  let activeController: AbortController | null = null;
  let requestSeq = 0;
  let inFlight = false;
  let forbidden = false;

  const hasActiveFilter = computed(() => filterQuery.value.trim().length > 0);
  const summaryClients = computed(() => allClients.value);

  const compiledFilter = computed(() =>
    compileSqlLikePattern(filterQuery.value)
  );

  const clients = computed<LocalClient[] | null>(() => {
    if (allClients.value === null) {
      return null;
    }
    const pattern = compiledFilter.value;
    const filtered = pattern
      ? allClients.value.filter((client) =>
          matchesClientFilter(client, pattern)
        )
      : [...allClients.value];
    return sortByProperty(filtered, 'name', globalStore.sortClient);
  });

  function avatarFor(name: string): string | undefined {
    if (!avatars.has(name)) {
      avatars.set(name, gravatarUrl(name));
    }
    return avatars.get(name);
  }

  function pruneCaches(
    presentIds: ReadonlySet<number>,
    presentNames: ReadonlySet<string>
  ) {
    for (const id of runtimes.keys()) {
      if (!presentIds.has(id)) {
        runtimes.delete(id);
      }
    }
    for (const name of avatars.keys()) {
      if (!presentNames.has(name)) {
        avatars.delete(name);
      }
    }
  }

  function toLocalClient(
    client: WGClientReturn,
    sampledAt: number,
    updateCharts: boolean
  ): LocalClient {
    const runtime = advanceClientRuntime(
      runtimes.get(client.id),
      client,
      sampledAt,
      updateCharts
    );
    runtimes.set(client.id, runtime);

    return {
      ...client,
      avatar: avatarFor(client.name),
      transferRxCurrent: runtime.transferRxCurrent,
      transferRxSeries: runtime.transferRxSeries,
      transferTxCurrent: runtime.transferTxCurrent,
      transferTxSeries: runtime.transferTxSeries,
    };
  }

  function cancelPending() {
    requestSeq++;
    activeController?.abort();
    activeController = null;
    inFlight = false;
    isRefreshing.value = false;
  }

  function reset() {
    cancelPending();
    allClients.value = null;
    filterQuery.value = '';
    status.value = 'idle';
    error.value = null;
    lastUpdatedAt.value = null;
    forbidden = false;
    runtimes.clear();
    avatars.clear();
  }

  watch(
    () => sessionScopeKey(authStore.userData),
    (nextScope, prevScope) => {
      if (nextScope !== prevScope) {
        reset();
      }
    }
  );

  async function refresh({
    updateCharts = false,
    fromPolling = false,
  } = {}): Promise<void> {
    if (fromPolling && (inFlight || forbidden)) {
      return;
    }
    if (!fromPolling) {
      forbidden = false;
    }

    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;
    const seq = ++requestSeq;
    const requestScope = sessionScopeKey(authStore.userData);

    inFlight = true;
    isRefreshing.value = true;
    if (allClients.value === null && status.value === 'idle') {
      status.value = 'loading';
    }

    try {
      const fetched = await requestFetch<WGClientReturn[]>('/api/client', {
        method: 'get',
        signal: controller.signal,
      });

      if (
        seq !== requestSeq ||
        sessionScopeKey(authStore.userData) !== requestScope
      ) {
        return;
      }

      const sampledAt = monotonicNow();
      const presentIds = new Set<number>();
      const presentNames = new Set<string>();
      const transformed = fetched.map((client) => {
        presentIds.add(client.id);
        presentNames.add(client.name);
        return toLocalClient(client, sampledAt, updateCharts);
      });

      pruneCaches(presentIds, presentNames);
      allClients.value = transformed;
      status.value = 'ready';
      error.value = null;
      forbidden = false;
      lastUpdatedAt.value = Date.now();
    } catch (err) {
      if (
        controller.signal.aborted ||
        isAbortError(err) ||
        seq !== requestSeq ||
        sessionScopeKey(authStore.userData) !== requestScope
      ) {
        return;
      }

      const httpStatus = extractHttpStatus(err);
      if (httpStatus === 401) {
        reset();
        authStore.userData = null;
        void navigateTo('/login');
        return;
      }

      if (httpStatus === 403) {
        reset();
        forbidden = true;
        status.value = 'error';
        error.value = toErrorMessage(err, 'Permission denied');
        return;
      }

      error.value = toErrorMessage(err, 'Failed to load clients');
      status.value = allClients.value !== null ? 'stale' : 'error';
    } finally {
      if (seq === requestSeq) {
        inFlight = false;
        isRefreshing.value = false;
        if (activeController === controller) {
          activeController = null;
        }
      }
    }
  }

  function setSearchQuery(query: string) {
    filterQuery.value = query;
  }

  return {
    clients,
    summaryClients,
    filterQuery,
    hasActiveFilter,
    status,
    error,
    lastUpdatedAt,
    isRefreshing,
    refresh,
    setSearchQuery,
    cancelPending,
    reset,
  };
});
