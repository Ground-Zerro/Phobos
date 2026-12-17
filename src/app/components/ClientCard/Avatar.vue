<template>
  <div class="relative h-10 w-10 shrink-0 self-start sm:self-center">
    <BaseAvatar :img="client.avatar" class="h-10 w-10">
      <IconsAvatar class="size-5 text-ink-3" />
    </BaseAvatar>

    <span
      v-if="active"
      class="pointer-events-none absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5"
    >
      <span
        class="absolute inline-flex h-full w-full rounded-full bg-success opacity-60 motion-safe:animate-ping motion-reduce:opacity-35"
      />
      <span
        class="absolute inline-flex h-full w-full rounded-full bg-success opacity-60 [animation-delay:0.6s] motion-safe:animate-ping motion-reduce:hidden"
      />
    </span>

    <Transition name="peer-dot">
      <span
        v-if="connected"
        class="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-success ring-2 ring-surface-1"
      />
      <span
        v-else
        class="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-ink-4/70 ring-2 ring-surface-1"
      />
    </Transition>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{
  client: LocalClient;
}>();

const connected = computed(
  () =>
    props.client.enabled &&
    isPeerConnected({
      latestHandshakeAt: props.client.latestHandshakeAt
        ? new Date(props.client.latestHandshakeAt)
        : null,
    })
);

const active = computed(
  () =>
    connected.value &&
    (props.client.transferRxCurrent ?? 0) +
      (props.client.transferTxCurrent ?? 0) >
      0
);
</script>

<style scoped lang="css">
.peer-dot-enter-active,
.peer-dot-leave-active {
  transition:
    transform var(--motion-base) var(--ease-out),
    opacity var(--motion-base) var(--ease-out);
}

.peer-dot-enter-from,
.peer-dot-leave-to {
  transform: scale(0);
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .peer-dot-enter-active,
  .peer-dot-leave-active {
    transition: none;
  }
}
</style>
