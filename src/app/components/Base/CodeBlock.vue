<template>
  <div
    class="hr-inset overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-ink-2"
  >
    <pre
      class="m-0 inline-block cursor-text select-all whitespace-pre"
      @click="selectCode"
    ><code ref="codeBlock">{{ code }}</code></pre>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  code: string;
}>();

const codeBlock = useTemplateRef('codeBlock');

function selectCode() {
  if (codeBlock.value) {
    const range = document.createRange();
    range.selectNodeContents(codeBlock.value);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }
}
</script>
