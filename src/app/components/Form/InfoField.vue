<template>
  <div class="flex items-center">
    <FormLabel :for="id">
      {{ label }}
    </FormLabel>
    <BaseTooltip v-if="description" :text="description">
      <IconsInfo class="size-4" />
    </BaseTooltip>
  </div>
  <div
    :id="id"
    class="hr-inset flex min-h-10 select-all items-center break-all px-3 py-2 font-mono text-xs text-ink-2"
  >
    {{ data ?? '—' }}
  </div>
</template>

<script lang="ts" setup>
defineProps<{
  id: string;
  label: string;
  description?: string;
  data?: string;
}>();
</script>
