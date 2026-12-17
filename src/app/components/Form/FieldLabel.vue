<template>
  <div class="flex items-center">
    <label
      v-if="forId"
      :for="forId"
      class="text-[13px] font-medium text-ink-2"
      >{{ label }}</label
    >
    <span v-else class="text-[13px] font-medium text-ink-2">{{ label }}</span>
    <BaseTooltip v-if="hint" :text="hint">
      <IconsInfo class="size-4" />
    </BaseTooltip>
  </div>
</template>

<script lang="ts" setup>
defineProps<{ label: string; hint?: string; forId?: string }>();
</script>
