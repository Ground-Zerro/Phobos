<template>
  <div class="relative w-full sm:w-64">
    <IconsMagnifyingGlass
      class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-4"
    />
    <input
      v-model="searchQuery"
      type="text"
      :placeholder="$t('client.search')"
      class="hr-control pl-9 pr-8"
    />
    <div
      class="pointer-events-none absolute inset-y-0 right-1.5 flex items-center"
    >
      <Transition name="hr-clear-btn">
        <button
          v-if="searchQuery"
          type="button"
          class="hr-icon-action hr-clear-btn pointer-events-auto h-6 w-6 min-w-6 rounded-full"
          :aria-label="$t('client.clearSearch')"
          :title="$t('client.clearSearch')"
          @click="clearSearch"
        >
          <IconsClose class="hr-clear-btn-icon size-3.5" />
        </button>
      </Transition>
    </div>
  </div>
</template>

<script setup lang="ts">
const clientsStore = useClientsStore();

const searchQuery = computed({
  get: () => clientsStore.filterQuery,
  set: (value: string) => clientsStore.setSearchQuery(value),
});

function clearSearch() {
  clientsStore.setSearchQuery('');
}
</script>

<style scoped lang="css">
.hr-clear-btn:active:not(:disabled) {
  scale: none;
}

.hr-clear-btn-icon {
  transition: transform var(--motion-fast) var(--ease-out);
}

.hr-clear-btn:active:not(:disabled) .hr-clear-btn-icon {
  transform: scale(0.88);
}

.hr-clear-btn-enter-active,
.hr-clear-btn-leave-active {
  transition: opacity var(--motion-fast) var(--ease-out);
}

.hr-clear-btn-enter-from,
.hr-clear-btn-leave-to {
  opacity: 0;
}

.hr-clear-btn-enter-from .hr-clear-btn-icon,
.hr-clear-btn-leave-to .hr-clear-btn-icon {
  transform: scale(0.82);
}

@media (prefers-reduced-motion: reduce) {
  .hr-clear-btn-icon,
  .hr-clear-btn-enter-active,
  .hr-clear-btn-leave-active {
    transition: none;
  }

  .hr-clear-btn:active:not(:disabled) .hr-clear-btn-icon {
    transform: none;
  }
}
</style>
