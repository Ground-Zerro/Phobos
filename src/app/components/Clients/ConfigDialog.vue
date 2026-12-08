<template>
  <BaseDialog v-model:open="open" :trigger-class="triggerClass" size="lg">
    <template #trigger>
      <slot />
    </template>
    <template #title>
      {{ $t('client.config') }}
    </template>
    <template #description>
      <div v-if="config" class="flex flex-col gap-3">
        <div
          v-if="hasSocks5"
          class="rounded-hr-s border border-accent-line bg-accent-soft px-3.5 py-2.5 text-xs leading-relaxed text-accent-ink"
        >
          {{ $t('client.socks5ConfigNote') }}
        </div>
        <BaseCodeBlock :code="config" />
      </div>
      <div v-else class="flex items-center justify-center py-8 text-ink-3">
        <IconsLoading class="size-5 animate-spin text-accent-ink" />
        <span class="ml-2 text-sm">{{ $t('general.loading') }}</span>
      </div>
    </template>
    <template #actions>
      <DialogClose as-child>
        <BaseButton variant="ghost">{{ $t('dialog.cancel') }}</BaseButton>
      </DialogClose>
      <DialogClose as-child>
        <BaseButton variant="primary" @click="copyCode">
          {{ $t('copy.copy') }}
        </BaseButton>
      </DialogClose>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
const props = defineProps<{
  triggerClass?: string;
  clientId: number;
  hasSocks5?: boolean;
}>();

const { t } = useI18n();
const { open, config, copyText } = useClientConfig(
  () => `/api/client/${props.clientId}/config`
);

function copyCode() {
  return copyText(config.value, {
    success: t('copy.copied'),
    failure: t('copy.failed'),
  });
}
</script>
