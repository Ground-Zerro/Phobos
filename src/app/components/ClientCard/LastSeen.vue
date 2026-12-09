<template>
  <span
    v-if="client.latestHandshakeAt"
    class="inline-flex items-center gap-1.5 text-[11.5px] text-ink-3"
    :title="$t('client.lastSeen') + $d(new Date(client.latestHandshakeAt))"
  >
    <span class="text-ink-4" aria-hidden="true">·</span>
    <span>{{ formatTimeAgo(new Date(client.latestHandshakeAt), locale) }}</span>
  </span>
</template>

<script setup lang="ts">
const { locale } = useI18n();

defineProps<{
  client: LocalClient;
}>();
</script>
