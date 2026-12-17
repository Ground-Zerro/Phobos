<template>
  <section class="hr-subcard mt-5 flex flex-col gap-4 p-4 sm:p-5">
    <FormHeading :description="$t('admin.tls.desc')">
      {{ $t('admin.tls.title') }}
    </FormHeading>

    <div
      v-if="status === 'pending'"
      class="flex items-center gap-2 text-sm text-ink-3"
    >
      <IconsLoading class="size-4 animate-spin text-accent-ink" />
      <span>{{ $t('general.loading') }}</span>
    </div>

    <div v-else-if="state" class="flex flex-col gap-4">
      <div
        class="hr-inset flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px]"
      >
        <span class="font-medium text-ink-2">
          {{ $t('admin.tls.current') }}
        </span>
        <span
          class="hr-pill"
          :class="state.origin === 'none' ? 'hr-pill-warn' : 'hr-pill-ok'"
        >
          <span
            class="hr-status-dot"
            :class="
              state.origin === 'none'
                ? 'hr-status-dot-warn'
                : 'hr-status-dot-ok'
            "
          />
          {{ $t(`admin.tls.origin.${state.origin}`) }}
        </span>
      </div>

      <TlsModeForm
        ref="form"
        :submitting="submitting"
        :submit-label="() => $t('admin.tls.apply')"
        @submit="apply"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
const { t } = useI18n();
const toast = useToast();
const form = useTemplateRef('form');
const submitting = ref(false);

const {
  data: state,
  status,
  refresh,
} = await useFetch('/api/admin/tls', { method: 'get' });

async function apply(body: Record<string, string>) {
  submitting.value = true;
  try {
    await $fetch('/api/admin/tls', { method: 'post', body });
    const scheme = body.mode === 'skip' ? 'http' : 'https';
    toast.showToast({
      type: 'success',
      message: t('admin.tls.appliedRestart', {
        url: `${scheme}://${window.location.host}/`,
      }),
    });
    form.value?.reset();
    await refresh();
  } catch (e) {
    toast.showToast({
      type: 'error',
      message: toErrorMessage(e, t('toast.unknown')),
    });
  } finally {
    submitting.value = false;
  }
}
</script>
