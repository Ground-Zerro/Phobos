<template>
  <DialogRoot v-model:open="open" :modal="true">
    <DialogTrigger
      v-if="$slots.trigger"
      :class="triggerClass"
      :aria-label="triggerAriaLabel"
    >
      <slot name="trigger" />
    </DialogTrigger>
    <DialogPortal>
      <DialogOverlay
        class="hr-overlay fixed inset-0 z-[900] bg-[var(--scrim)] backdrop-blur-[2px]"
      />
      <DialogContent
        :class="[
          'hr-modal-pop fixed left-1/2 top-1/2 z-[1000] flex max-h-[85dvh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-hr-l border border-line bg-surface-1 shadow-popover focus:outline-none',
          SIZE_CLASSES[size],
        ]"
      >
        <div
          v-if="$slots.title"
          class="flex items-center justify-between gap-3 border-b border-line px-6 py-4"
        >
          <DialogTitle
            class="m-0 min-w-0 truncate text-[17px] font-semibold text-ink-1"
          >
            <slot name="title" />
          </DialogTitle>
          <DialogClose as-child>
            <button
              type="button"
              class="hr-icon-action"
              :disabled="closeDisabled"
              :aria-label="$t('general.close')"
            >
              <IconsClose class="size-4" />
            </button>
          </DialogClose>
        </div>
        <div v-else class="flex justify-end px-4 pt-3">
          <DialogTitle class="sr-only">
            {{ triggerAriaLabel ?? $t('general.close') }}
          </DialogTitle>
          <DialogClose as-child>
            <button
              type="button"
              class="hr-icon-action"
              :disabled="closeDisabled"
              :aria-label="$t('general.close')"
            >
              <IconsClose class="size-4" />
            </button>
          </DialogClose>
        </div>

        <DialogDescription
          as="div"
          class="min-h-0 flex-1 overflow-y-auto px-6 py-5 text-[13.5px] leading-relaxed text-ink-2"
        >
          <slot name="description" />
        </DialogDescription>

        <div
          v-if="$slots.actions"
          class="flex flex-wrap items-center justify-end gap-2.5 border-t border-line bg-surface-2/60 px-6 py-4"
        >
          <slot name="actions" />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script lang="ts" setup>
const SIZE_CLASSES = {
  sm: 'max-w-[440px]',
  md: 'max-w-[540px]',
  lg: 'max-w-[700px]',
} as const;

withDefaults(
  defineProps<{
    triggerClass?: string;
    triggerAriaLabel?: string;
    size?: keyof typeof SIZE_CLASSES;
    closeDisabled?: boolean;
  }>(),
  {
    triggerClass: undefined,
    triggerAriaLabel: undefined,
    size: 'md',
    closeDisabled: false,
  }
);

const open = defineModel<boolean>('open', { default: false });
</script>
