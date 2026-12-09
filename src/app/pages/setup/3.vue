<template>
  <div class="flex flex-col gap-5">
    <p class="text-center text-sm leading-relaxed text-ink-3">
      {{ $t('setup.setupConfigDesc') }}
    </p>
    <form class="flex flex-col gap-4" @submit.prevent="submit">
      <div class="flex flex-col gap-1.5">
        <FormFieldHeader
          id="host"
          :label="$t('general.host')"
          :description="$t('setup.hostDesc')"
        />
        <BaseInput
          id="host"
          v-model.trim="host"
          name="host"
          type="text"
          class="font-mono"
          placeholder="vpn.example.com"
        />
      </div>
      <div class="mt-2 flex justify-center">
        <BaseButton variant="primary" size="lg" type="submit" class="w-full">
          {{ $t('general.continue') }}
        </BaseButton>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  layout: 'setup',
});

const host = ref<string | null>(null);

const _submit = useSubmit(
  '/api/setup/3',
  {
    method: 'post',
  },
  {
    revert: async (success) => {
      if (success) {
        await navigateTo('/setup/4');
      }
    },
    noSuccessToast: true,
  }
);

function submit() {
  const value = host.value?.trim();
  return _submit({ host: value ? value : null });
}
</script>
