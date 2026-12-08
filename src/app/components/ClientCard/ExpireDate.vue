<template>
  <span class="inline-flex items-center gap-1.5 text-[11.5px] text-ink-4">
    <span aria-hidden="true">·</span>
    <span>{{ expiredDateFormat(client.expiresAt) }}</span>
  </span>
</template>

<script setup lang="ts">
defineProps<{ client: LocalClient }>();

const { t, locale } = useI18n();

function expiredDateFormat(value: string | null) {
  if (value === null) return t('client.permanent');
  const dateTime = new Date(value);
  return dateTime.toLocaleDateString(locale.value, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
</script>
