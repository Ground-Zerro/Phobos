import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick, ref, type Ref } from 'vue';
import { useClientsStore, type WGClientReturn } from '../../app/stores/clients';

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeDto(overrides: Partial<WGClientReturn> = {}): WGClientReturn {
  return {
    id: 1,
    name: 'alpha',
    userId: 1,
    interfaceId: 'wg0',
    presetId: 1,
    enabled: true,
    ipv4Address: '10.8.0.2',
    ipv6Address: 'fdcc::2',
    publicKey: 'pubkey-1',
    socks5Login: null,
    socks5Password: null,
    mtu: 1420,
    dns: null,
    allowedIps: null,
    serverAllowedIps: [],
    firewallIps: null,
    persistentKeepalive: 25,
    preUp: '',
    postUp: '',
    preDown: '',
    postDown: '',
    expiresAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    installLink: null,
    endpoint: null,
    latestHandshakeAt: null,
    transferRx: 0,
    transferTx: 0,
    preset: { id: 1, name: 'default', isDefault: true, mode: 'WIREGUARD' },
    ...overrides,
  } as WGClientReturn;
}

describe('useClientsStore', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let navigateToMock: ReturnType<typeof vi.fn>;
  let authUser: Ref<{ id: number; username: string; role: number } | null>;
  let sortClient: Ref<boolean>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
    setActivePinia(createPinia());

    fetchMock = vi.fn();
    navigateToMock = vi.fn();
    authUser = ref({ id: 1, username: 'admin', role: 1 });
    sortClient = ref(true);

    vi.stubGlobal('useRequestFetch', () => fetchMock);
    vi.stubGlobal('useGlobalStore', () => ({
      get sortClient() {
        return sortClient.value;
      },
      set sortClient(v: boolean) {
        sortClient.value = v;
      },
    }));
    vi.stubGlobal('useAuthStore', () => ({
      get userData() {
        return authUser.value;
      },
      set userData(v: { id: number; username: string; role: number } | null) {
        authUser.value = v;
      },
    }));
    vi.stubGlobal('navigateTo', navigateToMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test('computes time-normalized rates and handles null counter gaps without spikes (D1 & D2)', async () => {
    const store = useClientsStore();

    fetchMock.mockResolvedValueOnce([
      makeDto({ id: 1, transferRx: 500, transferTx: 1000 }),
    ]);
    await store.refresh();
    expect(store.clients?.[0]?.transferTxCurrent).toBe(0);

    // 2 seconds later: +4000 TX -> 2000 B/s
    vi.advanceTimersByTime(2000);
    fetchMock.mockResolvedValueOnce([
      makeDto({ id: 1, transferRx: 1500, transferTx: 5000 }),
    ]);
    await store.refresh();
    expect(store.clients?.[0]?.transferTxCurrent).toBe(2000);
    expect(store.clients?.[0]?.transferRxCurrent).toBe(500);

    // Missing counter tick (null)
    vi.advanceTimersByTime(1000);
    fetchMock.mockResolvedValueOnce([
      makeDto({ id: 1, transferRx: null, transferTx: null }),
    ]);
    await store.refresh();
    expect(store.clients?.[0]?.transferTxCurrent).toBeNull();
    expect(store.clients?.[0]?.transferRxCurrent).toBeNull();

    // Counter recovers 1s later (2s total since 5000): +100 TX / 2s => 50 B/s
    vi.advanceTimersByTime(1000);
    fetchMock.mockResolvedValueOnce([
      makeDto({ id: 1, transferRx: 1540, transferTx: 5100 }),
    ]);
    await store.refresh();
    expect(store.clients?.[0]?.transferTxCurrent).toBe(50);
    expect(store.clients?.[0]?.transferRxCurrent).toBe(20);
  });

  test('uses a single canonical request per tick even with active filter (R3 & D3)', async () => {
    const store = useClientsStore();

    fetchMock.mockResolvedValueOnce([
      makeDto({ id: 1, name: 'wg-laptop', ipv4Address: '10.8.0.2' }),
      makeDto({ id: 2, name: 'socks5-phone', ipv4Address: '10.8.0.3' }),
    ]);
    await store.refresh();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Filtering derives synchronously from canonical snapshot: 0 extra fetches
    store.setSearchQuery('socks5');
    expect(store.hasActiveFilter).toBe(true);
    expect(store.filterQuery).toBe('socks5');
    expect(store.clients?.map((c) => c.name)).toEqual(['socks5-phone']);
    expect(store.summaryClients?.map((c) => c.name)).toEqual([
      'wg-laptop',
      'socks5-phone',
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Next polling tick still performs exactly ONE request without ?filter=
    vi.advanceTimersByTime(1000);
    fetchMock.mockResolvedValueOnce([
      makeDto({
        id: 1,
        name: 'wg-laptop',
        ipv4Address: '10.8.0.2',
        transferTx: 1000,
      }),
      makeDto({
        id: 2,
        name: 'socks5-phone',
        ipv4Address: '10.8.0.3',
        transferTx: 2000,
      }),
    ]);
    await store.refresh({ fromPolling: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[1]?.params).toBeUndefined();
    expect(store.clients?.[0]?.transferTx).toBe(2000);
    expect(store.summaryClients?.[1]?.transferTx).toBe(2000);
  });

  test('drops out-of-order responses, skips overlapping polls, and resets flags on cancelPending (D3 & R4)', async () => {
    const store = useClientsStore();
    const first = deferred<WGClientReturn[]>();
    const second = deferred<WGClientReturn[]>();

    // Transport ignores AbortSignal to verify sequence guard directly
    fetchMock
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const p1 = store.refresh();
    // Overlapping polling tick must be dropped while p1 is in flight
    await store.refresh({ fromPolling: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Explicit refresh supersedes p1
    const p2 = store.refresh();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    second.resolve([makeDto({ id: 2, name: 'newer' })]);
    await p2;
    expect(store.clients?.map((c) => c.name)).toEqual(['newer']);

    // Late resolution of first request must be ignored
    first.resolve([makeDto({ id: 1, name: 'stale-older' })]);
    await p1;
    expect(store.clients?.map((c) => c.name)).toEqual(['newer']);

    // cancelPending resets isRefreshing immediately and drops late response
    const third = deferred<WGClientReturn[]>();
    fetchMock.mockReturnValueOnce(third.promise);
    const p3 = store.refresh();
    expect(store.isRefreshing).toBe(true);
    store.cancelPending();
    expect(store.isRefreshing).toBe(false);

    third.resolve([makeDto({ id: 3, name: 'after-cancel' })]);
    await p3;
    expect(store.clients?.map((c) => c.name)).toEqual(['newer']);
    expect(store.isRefreshing).toBe(false);
  });

  test('distinguishes initial load error, stale snapshot on refresh error, and recovery via retry (D4)', async () => {
    const store = useClientsStore();

    // 1. Initial load fails
    fetchMock.mockRejectedValueOnce(new Error('Network offline'));
    await store.refresh();
    expect(store.status).toBe('error');
    expect(store.clients).toBeNull();
    expect(store.summaryClients).toBeNull();
    expect(store.error).toBe('Network offline');
    expect(store.lastUpdatedAt).toBeNull();

    // 2. Manual retry succeeds
    fetchMock.mockResolvedValueOnce([
      makeDto({ id: 1, name: 'alpha', transferTx: 1000 }),
    ]);
    await store.refresh();
    expect(store.status).toBe('ready');
    expect(store.error).toBeNull();
    expect(store.clients?.length).toBe(1);
    const firstSuccessAt = store.lastUpdatedAt;
    expect(firstSuccessAt).not.toBeNull();

    // 3. Subsequent refresh fails -> preserves snapshot as stale with timestamp
    vi.advanceTimersByTime(5000);
    fetchMock.mockRejectedValueOnce({
      statusCode: 503,
      data: { message: 'Service Unavailable' },
    });
    await store.refresh({ fromPolling: true });
    expect(store.status).toBe('stale');
    expect(store.error).toBe('Service Unavailable');
    expect(store.clients?.[0]?.name).toBe('alpha');
    expect(store.lastUpdatedAt).toBe(firstSuccessAt);

    // 4. Recovery restores ready status
    vi.advanceTimersByTime(1000);
    fetchMock.mockResolvedValueOnce([
      makeDto({ id: 1, name: 'alpha', transferTx: 1600 }),
    ]);
    await store.refresh();
    expect(store.status).toBe('ready');
    expect(store.error).toBeNull();
    expect(store.lastUpdatedAt).toBeGreaterThan(firstSuccessAt!);
  });

  test('handles 401 and 403 per session policy without leaking prior data (D4 & R2)', async () => {
    const store = useClientsStore();
    fetchMock.mockResolvedValueOnce([makeDto({ id: 1, name: 'admin-secret' })]);
    await store.refresh();
    store.setSearchQuery('secret');
    expect(store.clients?.length).toBe(1);

    // 401 wipes state, clears userData, and navigates to /login
    fetchMock.mockRejectedValueOnce({ statusCode: 401, message: 'Expired' });
    await store.refresh();
    expect(store.clients).toBeNull();
    expect(store.summaryClients).toBeNull();
    expect(store.filterQuery).toBe('');
    expect(authUser.value).toBeNull();
    expect(navigateToMock).toHaveBeenCalledWith('/login');

    // Re-authenticate and receive 403 -> clears data and surfaces error
    authUser.value = { id: 2, username: 'viewer', role: 2 };
    await nextTick();
    fetchMock.mockResolvedValueOnce([makeDto({ id: 2, name: 'viewer-peer' })]);
    await store.refresh();
    expect(store.clients?.length).toBe(1);

    fetchMock.mockRejectedValueOnce({
      statusCode: 403,
      data: { message: 'Permission denied' },
    });
    await store.refresh();
    expect(store.clients).toBeNull();
    expect(store.status).toBe('error');
    expect(store.error).toBe('Permission denied');
  });

  test('isolates state across same-tab account switch and discards prior-session in-flight responses (R2)', async () => {
    const store = useClientsStore();
    fetchMock.mockResolvedValueOnce([
      makeDto({ id: 1, name: 'admin-only-peer', transferTx: 999_000 }),
    ]);
    await store.refresh();
    store.setSearchQuery('admin');
    expect(store.clients?.[0]?.name).toBe('admin-only-peer');

    // Start another admin poll that is delayed
    const delayedAdminPoll = deferred<WGClientReturn[]>();
    fetchMock.mockReturnValueOnce(delayedAdminPoll.promise);
    const pendingAdminRefresh = store.refresh();

    // User logs out and logs in as another account in the same tab
    authUser.value = null;
    await nextTick();
    expect(store.clients).toBeNull();
    expect(store.summaryClients).toBeNull();
    expect(store.filterQuery).toBe('');
    expect(store.status).toBe('idle');

    authUser.value = { id: 2, username: 'viewer', role: 2 };
    await nextTick();

    // Delayed response from admin session arrives -> must be discarded
    delayedAdminPoll.resolve([
      makeDto({ id: 1, name: 'admin-only-peer', transferTx: 1_000_000 }),
    ]);
    await pendingAdminRefresh;
    expect(store.clients).toBeNull();
    expect(store.summaryClients).toBeNull();
  });
});
