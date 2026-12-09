<template>
  <BaseButton variant="fill" @click="toggleSort">
    <IconsArrowDown
      class="size-4 transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none"
      :class="{ 'rotate-180': !globalStore.sortClient }"
    />
    <span>{{ $t('client.sort') }}</span>
  </BaseButton>
</template>

<script setup lang="ts">
const globalStore = useGlobalStore();

function toggleSort() {
  globalStore.sortClient = !globalStore.sortClient;
}
</script>
