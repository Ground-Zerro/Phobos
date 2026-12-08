<template>
  <SelectRoot v-model="langProxy" :default-value="locale">
    <SelectTrigger
      class="hr-pill-btn h-[38px] gap-1.5 px-3 text-xs"
      :aria-label="$t('layout.selectLanguage')"
    >
      <IconsLanguage class="size-4 text-ink-3" />
      <SelectValue class="max-xs:hidden" />
      <IconsArrowDown class="size-3 text-ink-4" />
    </SelectTrigger>

    <SelectPortal>
      <SelectContent
        class="z-[950] max-h-72 min-w-44 overflow-hidden rounded-hr-m border border-line bg-surface-1 shadow-popover"
        position="popper"
        :side-offset="6"
      >
        <SelectViewport class="p-1.5">
          <SelectItem
            v-for="option in langs"
            :key="option.code"
            :value="option.code"
            class="relative flex cursor-pointer items-center justify-between rounded-hr-xs px-3 py-1.5 text-[13px] font-medium text-ink-2 outline-none transition-colors hover:bg-surface-3 hover:text-ink-1 data-[highlighted]:bg-surface-3 data-[state=checked]:bg-accent-soft data-[highlighted]:text-ink-1 data-[state=checked]:text-accent-ink"
          >
            <SelectItemText>
              {{ option.name }}
            </SelectItemText>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>

<script setup lang="ts">
const { locales, locale, setLocale } = useI18n();

const langProxy = ref(locale);

watchEffect(() => {
  setLocale(langProxy.value);
});

const langs = computed(() =>
  [...locales.value].sort((a, b) => a.code.localeCompare(b.code))
);
</script>
