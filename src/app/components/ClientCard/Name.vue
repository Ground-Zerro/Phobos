<template>
  <NuxtLink
    :to="`/clients/${client.id}`"
    class="max-w-full truncate text-[14.5px] font-semibold text-ink-1 no-underline transition-colors hover:text-accent-ink"
    :title="$t('client.createdOn') + $d(new Date(client.createdAt))"
  >
    {{ client.name }}
  </NuxtLink>
</template>

<script setup lang="ts">
defineProps<{
  client: LocalClient;
}>();
</script>
