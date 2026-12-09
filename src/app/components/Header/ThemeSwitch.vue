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
const THEME_TRANSITION_FALLBACK_MS = 220;
const THEME_TRANSITION_BUFFER_MS = 20;

const theme = useTheme();
let themeTimer: ReturnType<typeof setTimeout> | null = null;

function readThemeTransitionMs(): number {
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue('--motion-slow')
    .trim();
  let durationMs = THEME_TRANSITION_FALLBACK_MS;
  if (raw.endsWith('ms')) {
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) durationMs = parsed;
  } else if (raw.endsWith('s')) {
    const parsed = parseFloat(raw) * 1000;
    if (Number.isFinite(parsed) && parsed > 0) durationMs = parsed;
  }
  return Math.round(durationMs) + THEME_TRANSITION_BUFFER_MS;
}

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

  if (import.meta.client) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      clearThemeTransition();
    } else {
      if (themeTimer !== null) {
        clearTimeout(themeTimer);
      }
      document.documentElement.classList.add(THEME_TRANSITION_CLASS);
      themeTimer = setTimeout(clearThemeTransition, readThemeTransitionMs());
    }
  }

  theme.preference = themeCycle[theme.preference];
}

onBeforeUnmount(clearThemeTransition);
</script>

<style scoped lang="css">
.hr-icon-swap-enter-active,
.hr-icon-swap-leave-active {
  transition:
    opacity var(--motion-fast) var(--ease-out),
    transform var(--motion-fast) var(--ease-out);
}

.hr-icon-swap-enter-from {
  opacity: 0;
  transform: scale(0.75) rotate(-18deg);
}

.hr-icon-swap-leave-to {
  opacity: 0;
  transform: scale(0.75) rotate(18deg);
}

@media (prefers-reduced-motion: reduce) {
  .hr-icon-swap-enter-active,
  .hr-icon-swap-leave-active {
    transition: none;
  }
}
</style>
