<template>
  <BaseDialog :trigger-class="triggerClass" size="sm">
    <template #trigger><slot /></template>
    <template #title>
      <span class="text-danger-ink">{{ $t('client.deleteClient') }}</span>
    </template>
    <template #description>
      <p class="m-0 leading-relaxed text-ink-2">
        {{ $t('client.deleteDialog1') }}
        <strong class="font-semibold text-ink-1">{{ clientName }}</strong
        >? {{ $t('client.deleteDialog2') }}
      </p>
    </template>
    <template #actions>
      <DialogClose as-child>
        <BaseButton variant="ghost">{{ $t('dialog.cancel') }}</BaseButton>
      </DialogClose>
      <DialogClose as-child>
        <BaseButton variant="danger" @click="$emit('delete')">
          {{ $t('client.deleteClient') }}
        </BaseButton>
      </DialogClose>
    </template>
  </BaseDialog>
</template>

<script lang="ts" setup>
defineEmits(['delete']);
defineProps<{ triggerClass?: string; clientName: string }>();
</script>
