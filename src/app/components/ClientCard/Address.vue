<template>
  <span class="font-mono text-[11.5px] text-ink-3">
    {{ client.ipv4Address }}, {{ client.ipv6Address }}
  </span>
</template>

<script setup lang="ts">
defineProps<{
  client: LocalClient;
}>();
</script>
