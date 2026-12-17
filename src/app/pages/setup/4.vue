<template>
  <div class="flex flex-col gap-5">
    <p class="text-center text-sm leading-relaxed text-ink-3">
      {{ $t('setup.tls.desc') }}
    </p>

    <TlsModeForm
      v-if="!restarting"
      actions-class="flex justify-center pt-1"
      :submitting="submitting"
      :submit-label="
        (mode) =>
          mode === 'skip' ? $t('general.continue') : $t('setup.tls.generate')
      "
      @submit="submit"
    />

    <div
      v-else
      class="hr-subcard flex flex-col items-center gap-4 p-6 text-center"
    >
      <span
        class="flex h-12 w-12 items-center justify-center rounded-full border border-success-line bg-success-soft text-success-ink"
      >
        <IconsShield class="size-6" />
      </span>
      <p class="text-base font-semibold text-ink-1">
        {{ $t('setup.tls.restarting') }}
      </p>
      <p class="text-xs leading-relaxed text-ink-3">
        {{ $t('setup.tls.redirectPrompt') }}
      </p>
      <a
        :href="httpsUrl"
        class="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-hr-m bg-accent px-6 text-sm font-semibold text-accent-on no-underline shadow-accent-glow transition-colors hover:bg-accent-hover"
      >
        <span>{{ $t('setup.tls.openLink') }}</span>
        <span v-if="countdown > 0" class="font-mono opacity-80">
          ({{ countdown }})
        </span>
      </a>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  layout: 'setup',
});

const { t } = useI18n();
const toast = useToast();

const submitting = ref(false);
const restarting = ref(false);
const httpsUrl = ref('');
const countdown = ref(0);

const { pause, resume } = useIntervalFn(
  () => {
    countdown.value--;
    if (countdown.value <= 0) {
      pause();
      window.location.href = httpsUrl.value;
    }
  },
  1000,
  { immediate: false }
);

async function submit(body: Record<string, string>) {
  submitting.value = true;
  try {
    await $fetch('/api/setup/tls', { method: 'post', body });
    if (body.mode === 'skip') {
      window.location.href = '/login';
    } else {
      httpsUrl.value = `https://${window.location.host}/login`;
      restarting.value = true;
      countdown.value = 25;
      resume();
    }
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
