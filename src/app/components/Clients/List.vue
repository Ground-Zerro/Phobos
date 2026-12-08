<template>
  <div class="divide-y divide-line">
    <div
      v-for="client in clientsStore.clients"
      :key="client.id"
      class="hover:bg-surface-2/50 relative overflow-hidden transition-colors"
    >
      <ClientCard :client="client" />
    </div>
  </div>
</template>

<script setup lang="ts">
const clientsStore = useClientsStore();
</script>
