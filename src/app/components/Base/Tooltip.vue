<template>
  <TooltipProvider :delay-duration="200">
    <TooltipRoot :open="open" @update:open="open = $event">
      <TooltipTrigger
        class="ml-1.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-ink-4 outline-none transition-colors hover:bg-surface-3 hover:text-accent-ink focus-visible:ring-2 focus-visible:ring-accent/40"
        as-child
      >
        <button type="button" @click="open = !open">
          <slot />
        </button>
      </TooltipTrigger>
      <TooltipPortal>
        <TooltipContent
          class="hr-popover z-[1100] max-w-xs select-none whitespace-pre-line rounded-hr-s border border-line-strong bg-surface-1 px-3 py-2 text-xs leading-relaxed text-ink-2 shadow-popover will-change-[transform,opacity]"
          :side-offset="6"
        >
          {{ text }}
          <TooltipArrow class="fill-surface-1 stroke-line-strong" :width="10" />
        </TooltipContent>
      </TooltipPortal>
    </TooltipRoot>
  </TooltipProvider>
</template>

<script lang="ts" setup>
defineProps<{ text: string }>();

const open = ref(false);
</script>
