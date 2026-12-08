<template>
  <FormFieldHeader :id="id" :label="label" :description="description" />
  <BaseTextArea
    :id="id"
    v-model.trim="data"
    :name="id"
    :autocomplete="autocomplete"
    :disabled="disabled"
    class="font-mono text-xs"
  />
</template>

<script lang="ts" setup>
defineProps<{
  id: string;
  label: string;
  description?: string;
  autocomplete?: string;
  disabled?: boolean;
}>();

const data = defineModel<string>();
</script>
