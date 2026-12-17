<template>
  <Toggle
    :pressed="globalStore.uiShowCharts"
    class="hr-icon-btn"
    :class="globalStore.uiShowCharts ? 'hr-icon-btn-active' : ''"
    :title="$t('layout.toggleCharts')"
    :aria-label="$t('layout.toggleCharts')"
    @update:pressed="globalStore.toggleCharts"
  >
    <IconsChart class="size-[18px]" />
  </Toggle>
</template>

<script lang="ts" setup>
const globalStore = useGlobalStore();
</script>
