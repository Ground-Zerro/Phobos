<template>
  <SwitchRoot
    :id="id"
    v-model:checked="data"
    :name="id"
    class="relative inline-flex h-[22px] w-[40px] shrink-0 cursor-pointer items-center rounded-full bg-line-strong transition-colors duration-200 ease-[var(--ease-standard)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-accent motion-reduce:transition-none"
  >
    <SwitchThumb
      class="block h-[18px] w-[18px] translate-x-[2px] rounded-full bg-surface-1 shadow-sm transition-transform duration-200 ease-[var(--ease-spring)] will-change-transform data-[state=checked]:translate-x-[20px] data-[state=checked]:bg-white motion-reduce:transition-none"
    />
  </SwitchRoot>
</template>

<script lang="ts" setup>
defineProps<{ id?: string }>();
const data = defineModel<boolean>();
</script>
