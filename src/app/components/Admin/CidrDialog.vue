<template>
  <BaseDialog v-model:open="open" :trigger-class="triggerClass" size="sm">
    <template #trigger><slot /></template>
    <template #title>{{ $t('admin.interface.changeCidr') }}</template>
    <template #description>
      <div class="flex flex-col gap-3.5">
        <div class="flex flex-col gap-1.5">
          <FormLabel for="cidr-ipv4">IPv4</FormLabel>
          <BaseInput
            id="cidr-ipv4"
            v-model.trim="ipv4Cidr"
            type="text"
            class="font-mono"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <FormLabel for="cidr-ipv6">IPv6</FormLabel>
          <BaseInput
            id="cidr-ipv6"
            v-model.trim="ipv6Cidr"
            type="text"
            class="font-mono"
          />
        </div>
      </div>
    </template>
    <template #actions>
      <DialogClose as-child>
        <BaseButton variant="ghost">{{ $t('dialog.cancel') }}</BaseButton>
      </DialogClose>
      <DialogClose as-child>
        <BaseButton
          variant="primary"
          @click="$emit('change', ipv4Cidr, ipv6Cidr)"
        >
          {{ $t('dialog.change') }}
        </BaseButton>
      </DialogClose>
    </template>
  </BaseDialog>
</template>

<script lang="ts" setup>
defineEmits(['change']);
const props = defineProps<{
  triggerClass?: string;
  ipv4Cidr: string;
  ipv6Cidr: string;
}>();

const open = ref(false);
const ipv4Cidr = ref(props.ipv4Cidr);
const ipv6Cidr = ref(props.ipv6Cidr);

watch(open, (isOpen) => {
  if (isOpen) {
    ipv4Cidr.value = props.ipv4Cidr;
    ipv6Cidr.value = props.ipv6Cidr;
  }
});

watch(
  () => [props.ipv4Cidr, props.ipv6Cidr] as const,
  ([nextIpv4, nextIpv6]) => {
    if (!open.value) {
      ipv4Cidr.value = nextIpv4;
      ipv6Cidr.value = nextIpv6;
    }
  }
);
</script>
