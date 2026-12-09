<template>
  <component
    :is="as"
    :class="[
      'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold transition-all duration-150 ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ink disabled:pointer-events-none disabled:opacity-50 motion-safe:active:scale-[0.98]',
      SIZE_CLASSES[size],
      VARIANT_CLASSES[variant],
    ]"
  >
    <slot />
  </component>
</template>

<script setup lang="ts">
const VARIANT_CLASSES = {
  primary:
    'border border-transparent bg-accent text-accent-on shadow-accent-glow hover:bg-accent-hover',
  secondary:
    'border border-line-strong bg-surface-3 text-ink-1 hover:border-ink-4 hover:bg-surface-3/80',
  fill: 'border border-line-strong bg-surface-3 text-ink-1 hover:border-ink-4',
  accent:
    'border border-accent-line bg-accent-soft text-accent-ink hover:border-accent',
  ghost:
    'border border-line-strong bg-transparent text-ink-2 hover:bg-surface-3 hover:text-ink-1',
  add: 'border-[1.5px] border-dashed border-accent-line bg-accent-soft text-accent-ink hover:border-solid hover:border-accent',
  danger:
    'border border-transparent bg-danger text-white hover:bg-danger-hover',
  'danger-outline':
    'border border-danger-line bg-danger-soft text-danger-ink hover:border-danger hover:bg-danger hover:text-white',
} as const;

const SIZE_CLASSES = {
  sm: 'min-h-8 rounded-hr-xs px-3 text-xs',
  md: 'min-h-10 rounded-hr-s px-4 text-[13px]',
  lg: 'min-h-[46px] rounded-hr-m px-5 text-sm',
} as const;

withDefaults(
  defineProps<{
    as?: string;
    variant?: keyof typeof VARIANT_CLASSES;
    size?: keyof typeof SIZE_CLASSES;
  }>(),
  { as: 'button', variant: 'secondary', size: 'md' }
);
</script>
