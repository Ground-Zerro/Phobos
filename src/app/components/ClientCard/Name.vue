<template>
  <NuxtLink
    :to="`/clients/${client.id}`"
    class="max-w-full truncate text-[14.5px] font-semibold no-underline transition-colors hover:text-accent-ink"
    :class="client.enabled ? 'text-ink-1' : 'text-ink-2'"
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
