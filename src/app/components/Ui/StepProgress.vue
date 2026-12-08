<template>
  <div class="flex w-full items-center gap-2.5">
    <div
      v-for="n in totalSteps"
      :key="n"
      class="h-1.5 flex-1 rounded-full transition-colors duration-200"
      :class="step >= n ? 'bg-accent' : 'bg-surface-3'"
    />
  </div>
</template>

<script setup lang="ts">
defineProps<{ step: number; totalSteps: number }>();
</script>
