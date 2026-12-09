<template>
  <h3
    class="col-span-full mb-1 flex items-center border-b border-line pb-2.5 text-[15px] font-semibold tracking-tight text-ink-1"
  >
    <span><slot /></span>
    <BaseTooltip v-if="description" :text="description">
      <IconsInfo class="size-4" />
    </BaseTooltip>
  </h3>
</template>

<script lang="ts" setup>
defineProps<{ description?: string }>();
</script>
