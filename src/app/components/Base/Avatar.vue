<template>
  <AvatarRoot
    class="inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full border border-line bg-surface-3 align-middle"
  >
    <AvatarImage
      class="h-full w-full rounded-[inherit] object-cover"
      :src="img ?? ''"
    />
    <AvatarFallback
      class="flex h-full w-full items-center justify-center bg-surface-3 text-xs font-semibold text-ink-2"
      :delay-ms="600"
    >
      <slot />
    </AvatarFallback>
  </AvatarRoot>
</template>

<script lang="ts" setup>
defineProps<{ img?: string }>();
</script>
