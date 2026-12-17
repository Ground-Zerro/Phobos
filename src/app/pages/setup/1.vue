<template>
  <div class="flex flex-col items-center gap-6 py-4 text-center">
    <p class="max-w-md text-base leading-relaxed text-ink-2">
      {{ $t('setup.welcomeDesc') }}
    </p>
    <NuxtLink to="/setup/2" class="no-underline">
      <BaseButton variant="primary" size="lg" as="span">
        {{ $t('general.continue') }}
      </BaseButton>
    </NuxtLink>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  layout: 'setup',
});
</script>
