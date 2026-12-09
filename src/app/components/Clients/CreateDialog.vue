<template>
  <BaseDialog v-model:open="open" :trigger-class="triggerClass" size="sm">
    <template #trigger>
      <slot />
    </template>
    <template #title>
      {{ $t('client.new') }}
    </template>
    <template #description>
      <form class="flex flex-col gap-4" @submit.prevent="createClient">
        <div class="flex flex-col gap-1.5">
          <FormFieldHeader
            id="name"
            :label="$t('client.name')"
            :description="$t('client.nameHint')"
          />
          <BaseInput
            id="name"
            v-model.trim="name"
            name="name"
            type="text"
            autofocus
          />
          <p v-if="nameError" class="text-xs font-medium text-danger-ink">
            {{ nameError }}
          </p>
        </div>
        <div class="flex flex-col gap-1.5">
          <FormDateField
            id="expiresAt"
            v-model="expiresAt"
            :label="$t('client.expireDate')"
          />
        </div>
        <ClientsPresetSelect
          id="presetId"
          v-model="presetId"
          :presets="selectable"
        />
      </form>
    </template>
    <template #actions>
      <DialogClose as-child>
        <BaseButton variant="ghost">{{ $t('dialog.cancel') }}</BaseButton>
      </DialogClose>
      <BaseButton
        variant="primary"
        :disabled="!nameValid"
        @click="createClient"
      >
        {{ $t('client.create') }}
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<script lang="ts" setup>
const open = ref(false);
const name = ref<string>('');
const expiresAt = ref<string | null>(null);
const presetId = ref<number | null>(null);
const clientsStore = useClientsStore();

const { t } = useI18n();

defineProps<{ triggerClass?: string }>();

const { selectable } = await usePresetSummaries();

const existingNames = computed(
  () =>
    new Set(
      (clientsStore.summaryClients ?? []).map((c) =>
        normalizeClientName(c.name)
      )
    )
);

const nameError = computed(() => {
  const value = name.value.trim();
  if (value.length === 0) {
    return null;
  }
  switch (validateClientName(value)) {
    case 'tooLong':
      return t('client.nameError.tooLong', { max: CLIENT_NAME_MAX_LENGTH });
    case 'invalidChars':
      return t('client.nameError.invalidChars');
  }
  if (existingNames.value.has(normalizeClientName(value))) {
    return t('client.nameError.duplicate');
  }
  return null;
});

const nameValid = computed(
  () => name.value.trim().length > 0 && nameError.value === null
);

function createClient() {
  if (!nameValid.value) {
    return;
  }
  return _createClient({
    name: name.value.trim(),
    expiresAt: expiresAt.value,
    presetId: presetId.value,
  });
}

const _createClient = useSubmit(
  '/api/client',
  {
    method: 'post',
  },
  {
    revert: async (success) => {
      await clientsStore.refresh();
      if (success) {
        open.value = false;
        name.value = '';
        expiresAt.value = null;
        presetId.value = null;
      }
    },
    successMsg: t('client.created'),
  }
);
</script>
