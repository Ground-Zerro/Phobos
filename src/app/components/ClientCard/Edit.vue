<template>
  <NuxtLink
    class="hr-icon-action"
    :to="`/clients/${client.id}`"
    :title="$t('client.edit')"
    :aria-label="`${$t('client.edit')}: ${client.name}`"
  >
    <IconsEdit class="size-[18px]" />
  </NuxtLink>
</template>

<script setup lang="ts">
defineProps<{
  client: LocalClient;
}>();
</script>
