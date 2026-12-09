<template>
  <BaseDialog v-model:open="open" size="lg" :close-disabled="loading">
    <template #title>
      {{ $t('admin.warp.importTitle') }}
    </template>

    <template #description>
      <div class="flex flex-col gap-3">
        <p class="m-0 text-[13.5px] leading-relaxed text-ink-3">
          {{ $t('admin.warp.importDesc') }}
        </p>

        <BaseTextArea
          v-model="configText"
          class="h-72 w-full resize-none font-mono text-xs"
          :disabled="loading || fetching"
        />

        <p
          v-if="errorMsg"
          class="rounded-hr-s border border-danger-line bg-danger-soft px-3 py-2 text-xs font-medium text-danger-ink"
        >
          {{ errorMsg }}
        </p>
      </div>
    </template>

    <template #actions>
      <DialogClose as-child>
        <BaseButton variant="ghost" :disabled="loading" @click="onCancel">
          {{ $t('dialog.cancel') }}
        </BaseButton>
      </DialogClose>
      <BaseButton
        variant="primary"
        :disabled="loading || fetching || !configText.trim()"
        @click="apply"
      >
        {{ loading ? $t('general.loading') : $t('admin.warp.importApply') }}
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
const emit = defineEmits<{ success: [] }>();

const { t } = useI18n();
const toast = useToast();

const open = defineModel<boolean>('open', { default: false });
const configText = ref('');
const loading = ref(false);
const fetching = ref(false);
const errorMsg = ref('');

async function loadCurrentConfig() {
  fetching.value = true;
  try {
    const text = await $fetch<string>('/api/admin/warp/export', {
      responseType: 'text',
    });
    configText.value = typeof text === 'string' ? text : String(text ?? '');
  } catch {
    configText.value = '';
  } finally {
    fetching.value = false;
  }
}

watch(open, (isOpen) => {
  if (isOpen) {
    errorMsg.value = '';
    loadCurrentConfig();
  } else {
    configText.value = '';
    errorMsg.value = '';
  }
});

function onCancel() {
  open.value = false;
}

async function apply() {
  errorMsg.value = '';
  loading.value = true;
  try {
    await $fetch('/api/admin/warp/import', {
      method: 'post',
      body: { config: configText.value },
    });
    open.value = false;
    toast.showToast({
      type: 'success',
      message: t('admin.warp.importSuccess'),
    });
    emit('success');
  } catch (e: unknown) {
    const msg =
      e instanceof Error
        ? e.message
        : ((e as { data?: { message?: string } })?.data?.message ??
          t('general.error'));
    errorMsg.value = msg;
  } finally {
    loading.value = false;
  }
}
</script>
