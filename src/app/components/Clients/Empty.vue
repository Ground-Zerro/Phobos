<template>
  <div
    class="flex flex-col items-center justify-center gap-4 px-6 py-14 text-center"
  >
    <div
      class="flex h-14 w-14 items-center justify-center rounded-full border border-line bg-surface-2 text-ink-3"
    >
      <IconsUsers class="size-7" />
    </div>
    <p class="max-w-sm text-sm text-ink-3">
      {{ $t('client.empty') }}
    </p>
    <ClientsCreateDialog>
      <BaseButton variant="add" as="span">
        <IconsPlus class="size-4" />
        <span>{{ $t('client.new') }}</span>
      </BaseButton>
    </ClientsCreateDialog>
  </div>
</template>
