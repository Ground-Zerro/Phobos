<template>
  <input v-model="data" class="hr-control" />
</template>

<script lang="ts" setup>
const data = defineModel<unknown>();
</script>
