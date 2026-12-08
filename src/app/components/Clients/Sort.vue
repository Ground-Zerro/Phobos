<template>
  <BaseButton variant="fill" @click="toggleSort">
    <IconsArrowDown v-if="globalStore.sortClient === true" class="size-4" />
    <IconsArrowUp v-else class="size-4" />
    <span>{{ $t('client.sort') }}</span>
  </BaseButton>
</template>

<script setup lang="ts">
const globalStore = useGlobalStore();
const clientsStore = useClientsStore();

function toggleSort() {
  globalStore.sortClient = !globalStore.sortClient;
  clientsStore.resort();
}
</script>
