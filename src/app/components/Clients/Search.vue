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
      @input="updateSearch"
    />
    <button
      v-if="searchQuery"
      type="button"
      class="hr-icon-action absolute right-1.5 top-1/2 h-6 w-6 min-w-6 -translate-y-1/2 rounded-full"
      :aria-label="$t('client.clearSearch')"
      :title="$t('client.clearSearch')"
      @click="clearSearch"
    >
      <IconsClose class="size-3.5" />
    </button>
  </div>
</template>

<script setup lang="ts">
const clientsStore = useClientsStore();
const searchQuery = ref('');

const updateSearch = useDebounceFn(() => {
  clientsStore.setSearchQuery(searchQuery.value);
}, 300);

function clearSearch() {
  searchQuery.value = '';
  clientsStore.setSearchQuery('');
}
</script>
