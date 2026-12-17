<template>
  <div class="hr-client-list divide-y divide-line">
    <div
      v-for="client in clientsStore.clients"
      :key="client.id"
      class="relative overflow-hidden transition-colors hover:bg-surface-2/50"
    >
      <ClientCard :client="client" />
    </div>
  </div>
</template>

<script setup lang="ts">
const clientsStore = useClientsStore();
</script>
