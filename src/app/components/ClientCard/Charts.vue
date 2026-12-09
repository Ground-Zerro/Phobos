<template>
  <div
    class="grid h-24 grid-cols-1 overflow-hidden rounded-hr-xs border border-line/70 bg-surface-2/70 sm:h-14 sm:grid-cols-2"
  >
    <div
      :class="`relative h-full border-b border-line/60 sm:border-b-0 sm:border-r ${globalStore.uiChartType === 'line' ? 'line-chart' : ''}`"
    >
      <span
        class="pointer-events-none absolute left-2 top-1 z-10 font-mono text-[10px] font-semibold text-success-ink"
        aria-hidden="true"
      >
        ↓ {{ $t('client.download') }}
      </span>
      <BaseChart
        :options="chartOptions('tx')"
        :series="client.transferTxSeries"
      />
    </div>
    <div
      :class="`relative h-full ${globalStore.uiChartType === 'line' ? 'line-chart' : ''}`"
    >
      <span
        class="pointer-events-none absolute left-2 top-1 z-10 font-mono text-[10px] font-semibold text-accent-ink"
        aria-hidden="true"
      >
        ↑ {{ $t('client.upload') }}
      </span>
      <BaseChart
        :options="chartOptions('rx')"
        :series="client.transferRxSeries"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ApexOptions } from 'apexcharts';

defineProps<{
  client: LocalClient;
}>();

const globalStore = useGlobalStore();
const theme = useTheme();

const sharedOptions = computed(
  () =>
    ({
      chart: {
        type: globalStore.uiChartType,
        background: 'transparent',
        stacked: false,
        toolbar: { show: false },
        animations: { enabled: false },
        parentHeightOffset: 0,
        sparkline: { enabled: true },
      },
      stroke: {
        curve: 'smooth',
        width: UI_CHART_PROPS[globalStore.uiChartType].strokeWidth,
      },
      fill: {
        type: 'gradient',
        gradient: {
          shade: theme.value,
          type: 'vertical',
          shadeIntensity: 0,
          opacityFrom: 0.35,
          opacityTo: 0.02,
          stops: [0, 100],
        },
      },
      dataLabels: { enabled: false },
      plotOptions: { bar: { horizontal: false } },
      xaxis: {
        labels: { show: false },
        axisTicks: { show: false },
        axisBorder: { show: false },
      },
      yaxis: { labels: { show: false }, min: 0 },
      tooltip: { enabled: false },
      legend: { show: false },
      grid: {
        show: false,
        padding: { left: 0, right: 0, bottom: 0, top: 14 },
        column: { opacity: 0 },
        xaxis: { lines: { show: false } },
      },
    }) satisfies ApexOptions
);

const colored = computed(() => ({
  tx: { ...sharedOptions.value, colors: [CHART_COLORS.tx[theme.value]] },
  rx: { ...sharedOptions.value, colors: [CHART_COLORS.rx[theme.value]] },
}));

function chartOptions(direction: 'tx' | 'rx') {
  return colored.value[direction];
}
</script>

<style scoped lang="css">
.line-chart .apexcharts-svg {
  transform: translateY(2px);
}
</style>
