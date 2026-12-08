<template>
  <main class="flex flex-col gap-5">
    <section v-if="stats" class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div class="hr-panel flex flex-col gap-1.5 px-4 py-3.5">
        <span class="text-xs font-medium text-ink-3">
          {{ $t('pages.clients') }}
        </span>
        <div class="flex items-baseline justify-between gap-2">
          <span class="font-mono text-2xl font-bold tabular-nums text-ink-1">
            {{ stats.total }}
          </span>
          <span class="hr-pill hr-pill-accent text-[11px] tabular-nums">
            {{ stats.enabled }} {{ $t('client.enabled').toLowerCase() }}
          </span>
        </div>
      </div>

      <div class="hr-panel flex flex-col gap-1.5 px-4 py-3.5">
        <span class="text-xs font-medium text-ink-3">
          {{ $t('admin.warp.online') }}
        </span>
        <div class="flex items-center justify-between gap-2">
          <span class="font-mono text-2xl font-bold tabular-nums text-ink-1">
            {{ stats.online }}
          </span>
          <span
            class="hr-pill text-[11px]"
            :class="stats.online > 0 ? 'hr-pill-ok' : ''"
          >
            <span
              class="hr-status-dot"
              :class="stats.online > 0 ? 'hr-status-dot-ok animate-pulse' : ''"
            />
            {{
              stats.online > 0
                ? $t('admin.warp.online')
                : $t('admin.warp.offline')
            }}
          </span>
        </div>
      </div>

      <div class="hr-panel flex flex-col gap-1.5 px-4 py-3.5">
        <span class="flex items-center gap-1.5 text-xs font-medium text-ink-3">
          <IconsArrowDown class="size-3.5 text-success-ink" />
          <span>{{ $t('client.totalDownload').replace(/:\s*$/, '') }}</span>
        </span>
        <div
          class="flex items-baseline justify-between gap-2 font-mono tabular-nums"
        >
          <span class="text-lg font-bold text-ink-1 sm:text-xl">
            {{ bytes(stats.downloadRate) }}/s
          </span>
          <span class="text-xs text-ink-3">
            {{ bytes(stats.downloadTotal) }}
          </span>
        </div>
      </div>

      <div class="hr-panel flex flex-col gap-1.5 px-4 py-3.5">
        <span class="flex items-center gap-1.5 text-xs font-medium text-ink-3">
          <IconsArrowUp class="size-3.5 text-accent-ink" />
          <span>{{ $t('client.totalUpload').replace(/:\s*$/, '') }}</span>
        </span>
        <div
          class="flex items-baseline justify-between gap-2 font-mono tabular-nums"
        >
          <span class="text-lg font-bold text-ink-1 sm:text-xl">
            {{ bytes(stats.uploadRate) }}/s
          </span>
          <span class="text-xs text-ink-3">
            {{ bytes(stats.uploadTotal) }}
          </span>
        </div>
      </div>
    </section>

    <Panel>
      <PanelHead>
        <PanelHeadTitle>
          <span>{{ $t('pages.clients') }}</span>
          <span
            v-if="clientsStore.clients !== null"
            class="hr-pill tabular-nums"
          >
            {{ clientsStore.clients.length }}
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

      <ClientsList
        v-if="clientsStore.clients && clientsStore.clients.length > 0"
      />
      <ClientsEmpty
        v-if="clientsStore.clients && clientsStore.clients.length === 0"
      />
      <div
        v-if="clientsStore.clients === null"
        class="flex items-center justify-center gap-2.5 py-14 text-sm text-ink-3"
      >
        <IconsLoading class="size-5 animate-spin text-accent" />
        <span>{{ $t('general.loading') }}</span>
      </div>
    </Panel>
  </main>
</template>

<script setup lang="ts">
const globalStore = useGlobalStore();
const clientsStore = useClientsStore();

const intervalId = ref<NodeJS.Timeout | null>(null);

const stats = computed(() => {
  const list = clientsStore.clients;
  if (!list) return null;

  let enabled = 0;
  let online = 0;
  let downloadRate = 0;
  let downloadTotal = 0;
  let uploadRate = 0;
  let uploadTotal = 0;

  for (const client of list) {
    if (client.enabled) enabled++;
    if (
      isPeerConnected({
        latestHandshakeAt: client.latestHandshakeAt
          ? new Date(client.latestHandshakeAt)
          : null,
      })
    ) {
      online++;
    }
    downloadRate += Math.max(0, client.transferTxCurrent ?? 0);
    downloadTotal += Math.max(0, client.transferTx ?? 0);
    uploadRate += Math.max(0, client.transferRxCurrent ?? 0);
    uploadTotal += Math.max(0, client.transferRx ?? 0);
  }

  return {
    total: list.length,
    enabled,
    online,
    downloadRate,
    downloadTotal,
    uploadRate,
    uploadTotal,
  };
});

clientsStore.refresh();

onMounted(() => {
  intervalId.value = setInterval(() => {
    clientsStore
      .refresh({
        updateCharts: globalStore.uiShowCharts,
      })
      .catch(console.error);
  }, 1000);
});

onUnmounted(() => {
  if (intervalId.value !== null) {
    clearInterval(intervalId.value);
    intervalId.value = null;
  }
});
</script>
