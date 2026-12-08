<template>
  <BaseButton
    :as="as"
    :variant="variant"
    :type="as === 'button' ? (type ?? 'button') : undefined"
    :disabled="disabled"
    class="col-span-full w-full"
  >
    {{ label }}
  </BaseButton>
</template>

<script lang="ts" setup>
import type { InputTypeHTMLAttribute } from 'vue';

withDefaults(
  defineProps<{
    label: string;
    type?: InputTypeHTMLAttribute;
    disabled?: boolean;
    as?: string;
    variant?:
      | 'secondary'
      | 'fill'
      | 'ghost'
      | 'accent'
      | 'danger'
      | 'danger-outline';
  }>(),
  { type: 'button', as: 'button', variant: 'secondary' }
);
</script>
