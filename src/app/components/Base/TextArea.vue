<template>
  <textarea
    v-model="data"
    class="hr-control min-h-[96px] resize-y py-2.5 leading-relaxed"
  />
</template>

<script lang="ts" setup>
const data = defineModel<string>();
</script>
