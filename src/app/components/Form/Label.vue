<template>
  <RLabel
    :for="props.for"
    class="text-[13.5px] font-medium leading-snug text-ink-2"
  >
    <slot />
  </RLabel>
</template>

<script lang="ts" setup>
import { Label as RLabel } from 'radix-vue';

const props = defineProps<{ for: string }>();
</script>
