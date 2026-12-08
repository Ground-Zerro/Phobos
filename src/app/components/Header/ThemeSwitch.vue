<template>
  <button
    type="button"
    class="hr-icon-btn"
    :title="$t(`theme.${theme.preference}`)"
    :aria-label="$t(`theme.${theme.preference}`)"
    @click="toggleTheme"
  >
    <IconsSun v-if="theme.preference === 'light'" class="size-[18px]" />
    <IconsMoon v-else-if="theme.preference === 'dark'" class="size-[18px]" />
    <IconsHalfMoon v-else class="size-[18px] fill-current" />
  </button>
</template>

<script lang="ts" setup>
const theme = useTheme();

function toggleTheme() {
  const themeCycle = {
    system: 'light',
    light: 'dark',
    dark: 'system',
  } as const;

  theme.preference = themeCycle[theme.preference];
}
</script>
