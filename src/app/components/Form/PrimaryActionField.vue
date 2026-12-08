<template>
  <BaseButton
    variant="primary"
    :type="type ?? 'button'"
    class="col-span-full w-full"
  >
    {{ label }}
  </BaseButton>
</template>

<script lang="ts" setup>
import type { InputTypeHTMLAttribute } from 'vue';

defineProps<{
  label: string;
  type?: InputTypeHTMLAttribute;
}>();
</script>
