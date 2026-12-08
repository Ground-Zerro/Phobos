<template>
  <SwitchRoot
    :id="id"
    v-model:checked="data"
    :name="id"
    class="focus-visible:ring-accent/40 relative inline-flex h-[22px] w-10 shrink-0 cursor-pointer items-center rounded-full bg-line-strong transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-accent"
  >
    <SwitchThumb
      class="block h-[18px] w-[18px] translate-x-0.5 rounded-full bg-surface-1 shadow-sm transition-transform duration-150 will-change-transform data-[state=checked]:translate-x-[20px] data-[state=checked]:bg-white"
    />
  </SwitchRoot>
</template>

<script lang="ts" setup>
defineProps<{ id?: string }>();
const data = defineModel<boolean>();
</script>
