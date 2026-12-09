<template>
  <button
    type="button"
    class="hr-icon-btn"
    :title="$t(`theme.${theme.preference}`)"
    :aria-label="$t(`theme.${theme.preference}`)"
    @click="toggleTheme"
  >
    <Transition name="hr-icon-swap" mode="out-in">
      <IconsSun
        v-if="theme.preference === 'light'"
        key="light"
        class="size-[18px]"
      />
      <IconsMoon
        v-else-if="theme.preference === 'dark'"
        key="dark"
        class="size-[18px]"
      />
      <IconsHalfMoon v-else key="system" class="size-[18px] fill-current" />
    </Transition>
  </button>
</template>

<script lang="ts" setup>
const THEME_TRANSITION_CLASS = 'hr-theme-transition';
const THEME_TRANSITION_MS = 240;

const theme = useTheme();
let themeTimer: ReturnType<typeof setTimeout> | null = null;

function clearThemeTransition() {
  if (themeTimer !== null) {
    clearTimeout(themeTimer);
    themeTimer = null;
  }
  if (import.meta.client) {
    document.documentElement.classList.remove(THEME_TRANSITION_CLASS);
  }
}

function toggleTheme() {
  const themeCycle = {
    system: 'light',
    light: 'dark',
    dark: 'system',
  } as const;

  if (
    import.meta.client &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    clearThemeTransition();
    document.documentElement.classList.add(THEME_TRANSITION_CLASS);
    themeTimer = setTimeout(clearThemeTransition, THEME_TRANSITION_MS);
  }

  theme.preference = themeCycle[theme.preference];
}

onBeforeUnmount(clearThemeTransition);
</script>
