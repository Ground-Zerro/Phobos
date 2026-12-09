<template>
  <template v-for="row in rows" :key="row.title">
    <div
      v-if="row.total"
      class="flex min-w-[78px] items-start gap-1.5 font-mono tabular-nums"
      :title="$t(row.title) + bytes(row.total)"
    >
      <component
        :is="row.icon"
        class="mt-0.5 size-3.5 shrink-0"
        :class="row.colorClass"
      />
      <div class="flex flex-col leading-tight">
        <span class="text-xs font-semibold text-ink-1">
          {{ row.current === null ? '—' : `${bytes(row.current)}/s` }}
        </span>
        <span class="mt-0.5 text-[10.5px] text-ink-3">
          {{ bytes(row.total) }}
        </span>
      </div>
    </div>
  </template>
</template>

<script setup lang="ts">
import { IconsArrowDown, IconsArrowUp } from '#components';

const props = defineProps<{
  client: LocalClient;
}>();

const rows = computed(() => [
  {
    title: 'client.totalDownload',
    icon: IconsArrowDown,
    colorClass: 'text-success-ink',
    total: props.client.transferTx,
    current: props.client.transferTxCurrent,
  },
  {
    title: 'client.totalUpload',
    icon: IconsArrowUp,
    colorClass: 'text-accent-ink',
    total: props.client.transferRx,
    current: props.client.transferRxCurrent,
  },
]);
</script>
