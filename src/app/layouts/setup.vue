<template>
  <div class="hr-theme-surface flex min-h-dvh flex-col bg-canvas text-ink-1">
    <header
      class="hr-theme-surface flex items-center justify-end gap-2 px-4 py-4 sm:px-7"
    >
      <HeaderLangSelector />
      <HeaderThemeSwitch />
    </header>

    <main
      class="mx-auto flex w-full max-w-[600px] flex-1 flex-col justify-center px-4 pb-10"
    >
      <UiBanner class="mb-4" />

      <Panel>
        <PanelBody class="flex flex-col gap-6 sm:p-8">
          <h2
            class="text-center text-xl font-bold tracking-tight text-ink-1 sm:text-2xl"
          >
            {{ $t('setup.welcome') }}
          </h2>

          <div :key="route.path" class="hr-page-enter">
            <slot />
          </div>

          <div class="pt-4">
            <UiStepProgress :step="step" :total-steps="SETUP_TOTAL_STEPS" />
          </div>
        </PanelBody>
      </Panel>
    </main>

    <UiFooter />
  </div>
</template>

<script lang="ts" setup>
const SETUP_TOTAL_STEPS = 4;

const route = useRoute();
const step = computed(() =>
  Number(route.path.match(/\/setup\/(\d)/)?.[1] ?? 1)
);
</script>
