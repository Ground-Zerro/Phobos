<template>
  <select v-model="model" class="hr-control cursor-pointer pr-9">
    <option
      v-for="option in options"
      :key="String(option.value)"
      :value="option.value"
    >
      {{ option.label }}
    </option>
  </select>
</template>

<script setup lang="ts" generic="T">
defineProps<{
  options: ReadonlyArray<{ value: T; label: string }>;
}>();

const model = defineModel<T>();
</script>
