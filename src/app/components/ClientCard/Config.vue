<template>
  <a
    :href="`/api/client/${client.id}/package.tar.gz`"
    :download="filename"
    class="hr-icon-action"
    :title="$t('client.downloadPackage')"
    :aria-label="$t('client.downloadPackage')"
  >
    <IconsDownload class="size-[18px]" />
  </a>
</template>

<script setup lang="ts">
const props = defineProps<{
  client: LocalClient;
}>();

const filename = computed(() => {
  const slug =
    props.client.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || `client-${props.client.id}`;
  return `phobos-${slug}.tar.gz`;
});
</script>
