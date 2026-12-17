<template>
  <main class="flex flex-col gap-5">
    <p class="whitespace-pre-line text-sm leading-relaxed text-ink-2">
      {{ $t('admin.introText') }}
    </p>

    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <NuxtLink
        v-for="item in sections"
        :key="item.id"
        :to="`/admin/${item.id}`"
        class="hr-subcard group flex items-center gap-3.5 p-4 no-underline transition-all duration-150 hover:border-accent-line hover:bg-surface-3/70"
      >
        <span
          class="flex h-10 w-10 shrink-0 items-center justify-center rounded-hr-s border border-line bg-surface-1 text-ink-3 transition-colors group-hover:border-accent-line group-hover:bg-accent-soft group-hover:text-accent-ink"
        >
          <component :is="item.icon" class="size-5" />
        </span>
        <span
          class="truncate text-sm font-semibold text-ink-1 transition-colors group-hover:text-accent-ink"
        >
          {{ item.name }}
        </span>
      </NuxtLink>
    </div>
  </main>
</template>

<script setup lang="ts">
import {
  IconsGlobe,
  IconsServer,
  IconsSettings,
  IconsShield,
  IconsSliders,
  IconsTerminal,
} from '#components';

const { t } = useI18n();

const sections = computed(() => [
  { id: 'general', name: t('pages.admin.general'), icon: IconsSettings },
  { id: 'config', name: t('pages.admin.config'), icon: IconsSliders },
  { id: 'interface', name: t('pages.admin.interface'), icon: IconsServer },
  { id: 'warp', name: t('pages.admin.warp'), icon: IconsGlobe },
  {
    id: 'obfuscator-presets',
    name: t('pages.admin.obfuscatorPresets'),
    icon: IconsShield,
  },
  { id: 'hooks', name: t('pages.admin.hooks'), icon: IconsTerminal },
]);
</script>
