<template>
  <BaseDialog
    v-model:open="open"
    size="sm"
    :trigger-aria-label="$t('client.showQR')"
  >
    <template #trigger>
      <slot />
    </template>
    <template #title>
      <span class="truncate">{{ clientName ?? $t('client.showQR') }}</span>
    </template>
    <template #description>
      <div class="flex flex-col items-center gap-3">
        <div
          class="mx-auto w-fit rounded-hr-m border border-line bg-white p-4 shadow-card"
        >
          <img
            ref="img"
            :src="qrCode"
            :alt="$t('client.showQR')"
            class="h-60 w-60 cursor-pointer object-contain sm:h-64 sm:w-64"
            :title="$t('copy.copyConfig')"
            @click="copyConfig"
          />
        </div>
        <p class="text-center text-xs text-ink-3">
          {{ $t('copy.copyConfig') }}
        </p>
      </div>
    </template>
    <template #actions>
      <BaseButton
        variant="accent"
        size="sm"
        :title="$t('client.copyLink')"
        @click="copyLink"
      >
        <IconsLink class="size-4" />
        <span>{{ $t('client.linkShort') }}</span>
      </BaseButton>
      <BaseButton
        variant="fill"
        size="sm"
        :title="$t('client.downloadPng')"
        @click="downloadPng"
      >
        <IconsDownload class="size-4" />
        <span>PNG</span>
      </BaseButton>
      <DialogClose as-child>
        <BaseButton variant="ghost" size="sm">
          {{ $t('dialog.cancel') }}
        </BaseButton>
      </DialogClose>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
const props = defineProps<{
  qrCode: string;
  configUrl: string;
  clientName?: string | null;
}>();

const toast = useToast();
const { t } = useI18n();
const img = useTemplateRef('img');
const { open, config, copyText } = useClientConfig(() => props.configUrl);

function copyConfig() {
  return copyText(config.value, {
    success: t('copy.copied'),
    failure: t('copy.failed'),
  });
}

function copyLink() {
  return copyText(
    config.value && buildPhobosLink(config.value, props.clientName ?? null),
    { success: t('client.linkCopied'), failure: t('client.linkFailed') }
  );
}

async function svgToPng() {
  if (!img.value || !img.value.complete || img.value.naturalWidth === 0) {
    throw new Error('image is not loaded');
  }

  const width = 1000;
  const height = 1000;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('was not able to create 2d context');
  }
  ctx.drawImage(img.value!, 0, 0, width, height);

  return new Promise<Blob>((res, rej) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        return rej(new Error('was not able to create blob'));
      }
      return res(blob);
    }, 'image/png');
  });
}

async function downloadPng() {
  try {
    const blob = await svgToPng();

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'client-config.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (e) {
    console.error('failed to download png', e);
    toast.showToast({ type: 'error', message: t('toast.unknown') });
  }
}
</script>
