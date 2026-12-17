<template>
  <div
    class="relative flex flex-col gap-3 px-4 py-3.5 sm:px-6 sm:py-4"
    :class="{ 'bg-surface-2/60': !client.enabled }"
  >
    <div
      class="flex flex-col justify-between gap-3.5 lg:flex-row lg:items-center"
    >
      <div class="flex min-w-0 flex-1 items-start gap-3.5 sm:items-center">
        <ClientCardAvatar :client="client" />

        <div class="flex min-w-0 flex-1 flex-col gap-1.5">
          <div class="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
            <ClientCardName :client="client" />
            <span
              v-if="!client.enabled"
              class="hr-pill h-[20px] px-2 text-[10.5px]"
            >
              <span class="hr-status-dot" aria-hidden="true" />
              {{ $t('general.disabled') }}
            </span>
            <span
              class="hr-pill h-[20px] px-2 text-[10.5px]"
              :class="
                client.enabled
                  ? isSocks5
                    ? 'hr-pill-accent'
                    : 'hr-pill-ok'
                  : ''
              "
              :title="$t('client.protocol')"
            >
              {{ isSocks5 ? 'SOCKS5' : 'WireGuard' }}
            </span>
            <span
              class="hr-pill h-auto min-h-[20px] min-w-0 max-w-full whitespace-normal px-2 py-0.5 text-[10.5px] leading-tight [overflow-wrap:anywhere]"
              :title="`${$t('client.preset')}: ${client.preset.name}`"
            >
              {{ client.preset.name }}
            </span>
          </div>

          <div
            class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3"
          >
            <ClientCardAddress :client="client" />
            <ClientCardLastSeen :client="client" />
            <ClientCardExpireDate :client="client" />
          </div>
        </div>
      </div>

      <div
        class="flex flex-wrap items-center justify-between gap-3 pl-[52px] sm:justify-end sm:pl-0"
      >
        <div
          v-if="client.transferTx || client.transferRx"
          class="flex items-center gap-4"
        >
          <ClientCardTransfer :client="client" />
        </div>

        <div
          class="flex items-center gap-1.5 rounded-hr-s border border-line bg-surface-2/80 px-2 py-1"
        >
          <div class="flex items-center pr-1.5">
            <ClientCardSwitch :client="client" />
          </div>
          <span class="h-4 w-px bg-line" aria-hidden="true" />
          <ClientCardEdit :client="client" />
          <ClientCardQRCode :client="client" />
          <ClientCardConfig :client="client" />
          <ClientCardInstallLinkBtn :client="client" />
        </div>
      </div>
    </div>

    <Transition name="hr-expand">
      <div v-if="globalStore.uiShowCharts" class="hr-expand-wrap">
        <div class="hr-expand-inner">
          <ClientCardCharts :client="client" />
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{
  client: LocalClient;
}>();

const globalStore = useGlobalStore();

const isSocks5 = computed(() => props.client.preset.mode === 'SOCKS5');
</script>
