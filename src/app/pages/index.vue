<template>
  <main class="flex flex-col gap-5">
    <section
      v-if="stats || clientsStore.status !== 'error'"
      :aria-label="$t('pages.clients')"
      class="grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
      <template v-if="stats">
        <div
          class="hr-panel hr-panel-interactive flex min-h-[82px] flex-col justify-between gap-1.5 px-4 py-3.5"
        >
          <span class="truncate text-xs font-medium text-ink-3">
            {{ $t('pages.clients') }}
          </span>
          <div class="flex flex-wrap items-baseline justify-between gap-1.5">
            <span class="font-mono text-2xl font-bold tabular-nums text-ink-1">
              {{ stats.total }}
            </span>
            <span class="hr-pill hr-pill-accent text-[11px] tabular-nums">
              {{ stats.enabled }}/{{ stats.total }} {{ $t('client.enabled') }}
            </span>
          </div>
        </div>

        <div
          class="hr-panel hr-panel-interactive flex min-h-[82px] flex-col justify-between gap-1.5 px-4 py-3.5"
          :title="$t('client.onlineWindowHint')"
        >
          <div class="flex items-center justify-between gap-1.5">
            <span class="truncate text-xs font-medium text-ink-3">
              {{ $t('client.online') }}
            </span>
            <span
              v-if="stats.socks5Total > 0"
              class="font-mono text-[10.5px] tabular-nums text-ink-4"
            >
              WG {{ stats.wgOnline }}/{{ stats.wgTotal }} · S5
              {{ stats.socks5Online }}/{{ stats.socks5Total }}
            </span>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-1.5">
            <span class="font-mono text-2xl font-bold tabular-nums text-ink-1">
              {{ stats.online }}
            </span>
            <span
              class="hr-pill text-[11px]"
              :class="stats.online > 0 ? 'hr-pill-ok' : ''"
            >
              <span
                class="hr-status-dot"
                :class="
                  stats.online > 0
                    ? 'hr-status-dot-ok motion-safe:animate-pulse'
                    : ''
                "
              />
              {{
                stats.online > 0 ? $t('client.online') : $t('client.offline')
              }}
            </span>
          </div>
        </div>

        <div
          class="hr-panel hr-panel-interactive flex min-h-[82px] flex-col justify-between gap-1.5 px-4 py-3.5"
        >
          <span
            class="flex items-center gap-1.5 text-xs font-medium text-ink-3"
          >
            <IconsArrowDown class="size-3.5 shrink-0 text-success-ink" />
            <span class="truncate">{{ $t('client.download') }}</span>
          </span>
          <div
            class="flex flex-wrap items-baseline justify-between gap-1.5 font-mono tabular-nums"
          >
            <span class="text-lg font-bold text-ink-1 sm:text-xl">
              {{ bytes(stats.downloadRate) }}/s
            </span>
            <span class="text-xs text-ink-3">
              {{ bytes(stats.downloadTotal) }}
            </span>
          </div>
        </div>

        <div
          class="hr-panel hr-panel-interactive flex min-h-[82px] flex-col justify-between gap-1.5 px-4 py-3.5"
        >
          <span
            class="flex items-center gap-1.5 text-xs font-medium text-ink-3"
          >
            <IconsArrowUp class="size-3.5 shrink-0 text-accent-ink" />
            <span class="truncate">{{ $t('client.upload') }}</span>
          </span>
          <div
            class="flex flex-wrap items-baseline justify-between gap-1.5 font-mono tabular-nums"
          >
            <span class="text-lg font-bold text-ink-1 sm:text-xl">
              {{ bytes(stats.uploadRate) }}/s
            </span>
            <span class="text-xs text-ink-3">
              {{ bytes(stats.uploadTotal) }}
            </span>
          </div>
        </div>
      </template>

      <template v-else>
        <div
          v-for="n in 4"
          :key="n"
          class="hr-panel flex min-h-[82px] flex-col justify-between gap-2 px-4 py-3.5 motion-safe:animate-pulse"
        >
          <div class="h-3.5 w-20 rounded bg-surface-3" />
          <div class="h-6 w-24 rounded bg-surface-3" />
        </div>
      </template>
    </section>

    <Transition name="hr-expand">
      <div v-if="clientsStore.status === 'stale'" class="hr-expand-wrap">
        <div class="hr-expand-inner">
          <div
            role="status"
            aria-live="polite"
            class="flex flex-wrap items-center justify-between gap-3 rounded-hr-m border border-warn-line bg-warn-soft px-4 py-3 text-xs text-warn-ink"
          >
            <div class="flex min-w-0 flex-wrap items-center gap-2">
              <span class="hr-status-dot hr-status-dot-warn shrink-0" />
              <span class="font-medium">{{ $t('client.staleWarning') }}</span>
              <span
                v-if="lastUpdatedLabel"
                class="font-mono tabular-nums opacity-85"
              >
                ({{ $t('client.lastUpdated', { time: lastUpdatedLabel }) }})
              </span>
            </div>
            <BaseButton
              variant="ghost"
              size="sm"
              type="button"
              :disabled="clientsStore.isRefreshing"
              @click="retry"
            >
              <IconsLoading
                v-if="clientsStore.isRefreshing"
                class="size-3.5 animate-spin"
              />
              <span>{{ $t('general.retry') }}</span>
            </BaseButton>
          </div>
        </div>
      </div>
    </Transition>

    <Panel>
      <PanelHead>
        <PanelHeadTitle>
          <span class="truncate">{{ $t('pages.clients') }}</span>
          <span
            v-if="clientsStore.clients !== null"
            class="hr-pill shrink-0 tabular-nums"
          >
            <template
              v-if="
                clientsStore.hasActiveFilter &&
                clientsStore.summaryClients !== null
              "
            >
              {{ clientsStore.clients.length }} /
              {{ clientsStore.summaryClients.length }}
            </template>
            <template v-else>
              {{ clientsStore.clients.length }}
            </template>
          </span>
        </PanelHeadTitle>
        <PanelHeadBoat>
          <ClientsSearch />
          <div class="flex items-center gap-2">
            <ClientsSort />
            <ClientsNew />
          </div>
        </PanelHeadBoat>
      </PanelHead>

      <div>
        <ClientsList
          v-if="clientsStore.clients && clientsStore.clients.length > 0"
        />
        <ClientsEmpty
          v-else-if="clientsStore.clients && clientsStore.clients.length === 0"
        />
        <div
          v-else-if="clientsStore.status === 'error'"
          role="alert"
          class="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center"
        >
          <p class="text-sm font-medium text-danger-ink">
            {{ $t('client.loadError') }}
          </p>
          <p v-if="clientsStore.error" class="max-w-md text-xs text-ink-3">
            {{ clientsStore.error }}
          </p>
          <BaseButton
            variant="primary"
            size="sm"
            type="button"
            :disabled="clientsStore.isRefreshing"
            @click="retry"
          >
            <IconsLoading
              v-if="clientsStore.isRefreshing"
              class="size-3.5 animate-spin"
            />
            <span>{{ $t('general.retry') }}</span>
          </BaseButton>
        </div>
        <div
          v-else
          class="flex items-center justify-center gap-2.5 py-14 text-sm text-ink-3"
        >
          <IconsLoading class="size-5 animate-spin text-accent-ink" />
          <span>{{ $t('general.loading') }}</span>
        </div>
      </div>
    </Panel>
  </main>
</template>

<script setup lang="ts">
const globalStore = useGlobalStore();
const clientsStore = useClientsStore();
const { locale } = useI18n();

const intervalId = ref<ReturnType<typeof setInterval> | null>(null);

const lastUpdatedLabel = computed(() => {
  if (clientsStore.lastUpdatedAt === null) {
    return null;
  }
  return new Intl.DateTimeFormat(locale.value, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(clientsStore.lastUpdatedAt));
});

const stats = computed(() => {
  const list = clientsStore.summaryClients;
  if (!list) return null;

  let enabled = 0;
  let online = 0;
  let wgTotal = 0;
  let wgOnline = 0;
  let socks5Total = 0;
  let socks5Online = 0;
  let downloadRate = 0;
  let downloadTotal = 0;
  let uploadRate = 0;
  let uploadTotal = 0;

  for (const client of list) {
    const isSocks5 = client.preset.mode === 'SOCKS5';
    if (isSocks5) {
      socks5Total++;
    } else {
      wgTotal++;
    }

    if (client.enabled) enabled++;

    const isConnected =
      client.enabled &&
      isPeerConnected({
        latestHandshakeAt: client.latestHandshakeAt
          ? new Date(client.latestHandshakeAt)
          : null,
      });

    if (isConnected) {
      online++;
      if (isSocks5) {
        socks5Online++;
      } else {
        wgOnline++;
      }
    }

    if (client.transferTxCurrent !== null) {
      downloadRate += Math.max(0, client.transferTxCurrent);
    }
    if (typeof client.transferTx === 'number') {
      downloadTotal += Math.max(0, client.transferTx);
    }
    if (client.transferRxCurrent !== null) {
      uploadRate += Math.max(0, client.transferRxCurrent);
    }
    if (typeof client.transferRx === 'number') {
      uploadTotal += Math.max(0, client.transferRx);
    }
  }

  return {
    total: list.length,
    enabled,
    online,
    wgTotal,
    wgOnline,
    socks5Total,
    socks5Online,
    downloadRate,
    downloadTotal,
    uploadRate,
    uploadTotal,
  };
});

function retry() {
  void clientsStore.refresh({ updateCharts: globalStore.uiShowCharts });
}

function handleBeforeUnload() {
  clientsStore.cancelPending();
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload);
  window.addEventListener('pagehide', handleBeforeUnload);
  void clientsStore.refresh({ updateCharts: globalStore.uiShowCharts });
  intervalId.value = setInterval(() => {
    void clientsStore.refresh({
      updateCharts: globalStore.uiShowCharts,
      fromPolling: true,
    });
  }, 1000);
});

onUnmounted(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload);
  window.removeEventListener('pagehide', handleBeforeUnload);
  if (intervalId.value !== null) {
    clearInterval(intervalId.value);
    intervalId.value = null;
  }
  clientsStore.cancelPending();
});
</script>
