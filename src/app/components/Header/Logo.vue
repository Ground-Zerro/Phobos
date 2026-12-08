<template>
  <NuxtLink
    to="/"
    class="group inline-flex items-center gap-3 text-ink-1 no-underline transition-opacity hover:opacity-90"
  >
    <span
      class="flex h-9 w-9 shrink-0 items-center justify-center rounded-hr-s border border-line bg-surface-1 p-1.5 shadow-card"
    >
      <img
        src="/logo.png"
        alt="PhobosWG"
        class="h-full w-full object-contain"
      />
    </span>
    <span class="flex flex-col leading-none">
      <span class="text-[20px] font-bold tracking-tight text-ink-1">
        Phobos<span class="text-accent">WG</span>
      </span>
      <span
        v-if="globalStore.information?.currentRelease"
        class="mt-1 font-mono text-[10.5px] font-medium text-ink-3"
      >
        {{ globalStore.information.currentRelease }}
      </span>
    </span>
  </NuxtLink>
</template>

<script setup lang="ts">
const globalStore = useGlobalStore();
</script>
