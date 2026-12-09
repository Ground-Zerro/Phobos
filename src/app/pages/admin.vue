<template>
  <div class="flex flex-col gap-5">
    <div class="flex flex-col gap-3">
      <div class="flex items-center justify-between gap-3">
        <NuxtLink
          to="/admin"
          class="text-xl font-bold tracking-tight text-ink-1 no-underline transition-colors hover:text-accent-ink"
        >
          {{ t('pages.admin.panel') }}
        </NuxtLink>
      </div>

      <div class="no-scrollbar overflow-x-auto pb-0.5">
        <nav
          :aria-label="t('layout.adminNav')"
          class="hr-seg w-max min-w-full sm:w-fit sm:min-w-0"
        >
          <NuxtLink
            v-for="item in menuItems"
            :key="item.id"
            :to="`/admin/${item.id}`"
            class="hr-seg-option"
            :class="{
              'hr-seg-option-active': route.path === `/admin/${item.id}`,
            }"
            :aria-current="
              route.path === `/admin/${item.id}` ? 'page' : undefined
            "
          >
            <component :is="item.icon" class="size-4 shrink-0" />
            <span>{{ item.name }}</span>
          </NuxtLink>
        </nav>
      </div>
    </div>

    <Panel>
      <PanelHead>
        <PanelHeadTitle>
          <component
            :is="activeMenuItem.icon"
            v-if="activeMenuItem.icon"
            class="size-5 shrink-0 text-accent-ink"
          />
          <span>{{ activeMenuItem.name }}</span>
        </PanelHeadTitle>
      </PanelHead>
      <PanelBody>
        <div :key="route.path" class="hr-page-enter">
          <NuxtPage />
        </div>
      </PanelBody>
    </Panel>
  </div>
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
const route = useRoute();

const menuItems = computed(() => [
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

const defaultItem = computed(() => ({
  id: '',
  name: t('pages.admin.panel'),
  icon: IconsSettings,
}));

const activeMenuItem = computed(() => {
  return (
    menuItems.value.find((item) => route.path === `/admin/${item.id}`) ??
    defaultItem.value
  );
});
</script>
