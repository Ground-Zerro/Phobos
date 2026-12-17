<template>
  <div class="flex flex-col gap-3.5">
    <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      <button
        v-for="opt in modes"
        :key="opt.value"
        type="button"
        class="flex flex-col items-start rounded-hr-m border p-3.5 text-left transition-all duration-150"
        :class="
          mode === opt.value
            ? 'border-accent-line bg-accent-soft text-ink-1 shadow-card-active'
            : 'border-line bg-surface-1 text-ink-2 hover:border-line-strong hover:bg-surface-3/60'
        "
        @click="mode = opt.value"
      >
        <div class="flex w-full items-center justify-between gap-2">
          <span class="text-[13.5px] font-semibold text-ink-1">
            {{ opt.label }}
          </span>
          <span
            class="h-4 w-4 shrink-0 rounded-full border-2 transition-colors"
            :class="
              mode === opt.value
                ? 'border-accent bg-accent ring-2 ring-accent/25'
                : 'border-line-strong bg-transparent'
            "
          />
        </div>
        <span class="mt-1 text-xs leading-relaxed text-ink-3">
          {{ opt.desc }}
        </span>
      </button>
    </div>

    <div v-if="mode === 'import'" class="flex flex-col gap-3">
      <div
        v-for="field in pemFields"
        :key="field.label"
        class="flex flex-col gap-1.5"
      >
        <label class="text-[13px] font-medium text-ink-2">
          {{ $t(field.label) }}
        </label>
        <textarea
          v-model="pem[field.key]"
          rows="5"
          :placeholder="field.placeholder"
          class="hr-control min-h-[110px] resize-y py-2.5 font-mono text-xs leading-relaxed"
        />
      </div>
    </div>

    <div v-if="mode === 'import-path'" class="flex flex-col gap-3">
      <div
        v-for="field in pathFields"
        :key="field.label"
        class="flex flex-col gap-1.5"
      >
        <label class="text-[13px] font-medium text-ink-2">
          {{ $t(field.label) }}
        </label>
        <BaseInput
          v-model.trim="paths[field.key]"
          type="text"
          class="font-mono text-xs"
          :placeholder="field.placeholder"
        />
      </div>
      <div
        class="rounded-hr-s border border-warn-line bg-warn-soft px-3.5 py-2.5 text-xs leading-relaxed text-warn-ink"
      >
        {{ $t('setup.tls.importPathHint') }}
      </div>
    </div>

    <div
      v-if="warning"
      class="rounded-hr-s border border-warn-line bg-warn-soft px-3.5 py-2.5 text-xs leading-relaxed text-warn-ink"
    >
      {{ warning }}
    </div>

    <div :class="actionsClass">
      <BaseButton
        variant="primary"
        :disabled="submitting || !canSubmit"
        @click="submit"
      >
        {{ submitLabel(mode) }}
      </BaseButton>
    </div>
  </div>
</template>

<script setup lang="ts">
type TlsMode = 'self-signed' | 'import' | 'import-path' | 'skip';

const props = defineProps<{
  submitting: boolean;
  submitLabel: (mode: TlsMode) => string;
  actionsClass?: string;
}>();

const emit = defineEmits<{ submit: [body: Record<string, string>] }>();

const { t } = useI18n();

const mode = ref<TlsMode>('self-signed');
const pem = reactive({ cert: '', key: '' });
const paths = reactive({ certPath: '', keyPath: '' });

const pemFields = [
  {
    key: 'cert',
    label: 'setup.tls.certLabel',
    placeholder: '-----BEGIN CERTIFICATE-----\n...',
  },
  {
    key: 'key',
    label: 'setup.tls.keyLabel',
    placeholder: '-----BEGIN PRIVATE KEY-----\n...',
  },
] as const;

const pathFields = [
  {
    key: 'certPath',
    label: 'setup.tls.certPathLabel',
    placeholder: '/root/cert/example.com/fullchain.pem',
  },
  {
    key: 'keyPath',
    label: 'setup.tls.keyPathLabel',
    placeholder: '/root/cert/example.com/privkey.pem',
  },
] as const;

const modes = computed<{ value: TlsMode; label: string; desc: string }[]>(
  () => [
    {
      value: 'self-signed',
      label: t('setup.tls.selfSigned'),
      desc: t('setup.tls.selfSignedDesc'),
    },
    {
      value: 'import',
      label: t('setup.tls.import'),
      desc: t('setup.tls.importDesc'),
    },
    {
      value: 'import-path',
      label: t('setup.tls.importPath'),
      desc: t('setup.tls.importPathDesc'),
    },
    {
      value: 'skip',
      label: t('setup.tls.skip'),
      desc: t('setup.tls.skipDesc'),
    },
  ]
);

const warning = computed(() => {
  if (mode.value === 'self-signed') return t('setup.tls.selfSignedHstsWarning');
  if (mode.value === 'skip') return t('setup.tls.skipWarning');
  return null;
});

const canSubmit = computed(() => {
  if (mode.value === 'import') {
    return pem.cert.trim().length > 0 && pem.key.trim().length > 0;
  }
  if (mode.value === 'import-path') {
    return paths.certPath.length > 0 && paths.keyPath.length > 0;
  }
  return true;
});

function submit() {
  if (props.submitting || !canSubmit.value) return;
  if (mode.value === 'import') {
    emit('submit', {
      mode: 'import',
      cert: pem.cert.trim(),
      key: pem.key.trim(),
    });
  } else if (mode.value === 'import-path') {
    emit('submit', { mode: 'import-path', ...paths });
  } else {
    emit('submit', { mode: mode.value });
  }
}

function reset() {
  pem.cert = '';
  pem.key = '';
  paths.certPath = '';
  paths.keyPath = '';
}

defineExpose({ reset });
</script>
