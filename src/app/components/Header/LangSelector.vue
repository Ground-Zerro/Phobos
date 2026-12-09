<template>
  <SelectRoot v-model="selectedLocale">
    <SelectTrigger
      class="hr-pill-btn group h-[38px] gap-1.5 px-2.5 text-xs sm:px-3"
      :aria-label="$t('layout.selectLanguage')"
    >
      <IconsLanguage class="size-4 text-ink-3" />
      <SelectValue class="max-xs:hidden" />
      <IconsArrowDown
        class="size-3 text-ink-4 transition-transform duration-200 ease-[var(--ease-spring)] group-data-[state=open]:rotate-180 motion-reduce:transition-none"
      />
    </SelectTrigger>

    <SelectPortal>
      <SelectContent
        class="hr-popover z-[950] max-h-72 min-w-44 overflow-hidden rounded-hr-m border border-line bg-surface-1 shadow-popover"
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

const selectedLocale = computed({
  get: () => locale.value,
  set: (code) => {
    setLocale(code);
  },
});

const langs = computed(() =>
  [...locales.value].sort((a, b) => a.code.localeCompare(b.code))
);
</script>
