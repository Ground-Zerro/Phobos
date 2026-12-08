<template>
  <div class="col-span-full flex flex-col gap-2.5">
    <div v-if="!data?.length" class="hr-inset px-3.5 py-2.5 text-xs text-ink-3">
      {{ data === null ? $t('form.nullNoItems') : $t('form.noItems') }}
    </div>
    <div v-else class="flex flex-col gap-2">
      <div v-for="(item, i) in data" :key="i" class="flex items-center gap-2">
        <input
          :value="item"
          :name="name"
          type="text"
          class="hr-control font-mono text-[13px]"
          @input="update($event, i)"
        />
        <button
          type="button"
          class="hr-icon-action hr-icon-action-danger h-10 w-10 min-w-10 rounded-hr-s border border-line bg-surface-1"
          :aria-label="$t('dialog.delete')"
          @click="remove(i)"
        >
          <IconsClose class="size-4" />
        </button>
      </div>
    </div>
    <div class="pt-0.5">
      <BaseButton variant="add" size="sm" type="button" @click="add">
        <IconsPlus class="size-3.5" />
        <span>{{ $t('form.add') }}</span>
      </BaseButton>
    </div>
  </div>
</template>

<script lang="ts" setup>
const props = defineProps<{ name: string; nullable?: boolean }>();
const data = defineModel<string[] | null>({ required: true });

function update(e: Event, i: number) {
  if (data.value) {
    data.value[i] = (e.target as HTMLInputElement).value;
  }
}

function add() {
  if (data.value === null) {
    data.value = [''];
  } else {
    data.value.push('');
  }
}

function remove(i: number) {
  if (!data.value) return;
  data.value.splice(i, 1);
  if (props.nullable && data.value.length === 0) {
    data.value = null;
  }
}
</script>
