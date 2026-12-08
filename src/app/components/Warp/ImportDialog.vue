<template>
  <DialogRoot v-model:open="open" :modal="true">
    <DialogPortal>
      <DialogOverlay
        class="fixed inset-0 z-[900] bg-[var(--scrim)] backdrop-blur-[2px]"
      />
      <DialogContent
        class="hr-modal-pop fixed left-1/2 top-1/2 z-[1000] flex max-h-[88dvh] w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-hr-l border border-line bg-surface-1 shadow-popover focus:outline-none"
      >
        <div
          class="flex items-center justify-between gap-3 border-b border-line px-6 py-4"
        >
          <DialogTitle class="m-0 text-[17px] font-semibold text-ink-1">
            {{ $t('admin.warp.importTitle') }}
          </DialogTitle>
          <DialogClose as-child>
            <button
              type="button"
              class="hr-icon-action"
              :disabled="loading"
              :aria-label="$t('dialog.cancel')"
              @click="onCancel"
            >
              <IconsClose class="size-4" />
            </button>
          </DialogClose>
        </div>

        <div
          class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 py-5"
        >
          <DialogDescription
            class="m-0 text-[13.5px] leading-relaxed text-ink-3"
          >
            {{ $t('admin.warp.importDesc') }}
          </DialogDescription>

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

        <div
          class="bg-surface-2/60 flex flex-wrap items-center justify-end gap-2.5 border-t border-line px-6 py-4"
        >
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
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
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
