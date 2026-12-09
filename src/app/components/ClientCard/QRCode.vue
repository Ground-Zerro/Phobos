<template>
  <ClientsQRCodeDialog
    :qr-code="`./api/client/${client.id}/qrcode.svg`"
    :config-url="`/api/client/${client.id}/config`"
    :client-name="client.name"
  >
    <span class="hr-icon-action" :title="$t('client.showQR')">
      <IconsQRCode class="size-[18px]" />
    </span>
  </ClientsQRCodeDialog>
</template>

<script setup lang="ts">
defineProps<{
  client: LocalClient;
}>();
</script>
