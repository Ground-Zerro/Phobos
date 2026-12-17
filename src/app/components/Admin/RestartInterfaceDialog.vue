<template>
  <BaseDialog :trigger-class="triggerClass" size="sm">
    <template #trigger><slot /></template>
    <template #title>
      <span class="text-danger-ink">{{ $t('admin.interface.restart') }}</span>
    </template>
    <template #description>
      <p class="m-0 leading-relaxed text-ink-2">
        {{ $t('admin.interface.restartWarn') }}
      </p>
    </template>
    <template #actions>
      <DialogClose as-child>
        <BaseButton variant="ghost">{{ $t('dialog.cancel') }}</BaseButton>
      </DialogClose>
      <DialogClose as-child>
        <BaseButton variant="danger" @click="$emit('restart')">
          {{ $t('admin.interface.restart') }}
        </BaseButton>
      </DialogClose>
    </template>
  </BaseDialog>
</template>

<script lang="ts" setup>
defineEmits(['restart']);
defineProps<{ triggerClass?: string }>();
</script>
