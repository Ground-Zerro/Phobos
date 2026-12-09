<template>
  <footer
    class="hr-theme-surface mt-auto border-t border-line bg-canvas px-4 py-4 sm:px-7"
  >
    <div
      class="mx-auto flex max-w-[1280px] flex-col items-center justify-between gap-3 text-xs text-ink-3 lg:flex-row"
    >
      <div
        class="flex flex-wrap items-center justify-center gap-2 lg:justify-start"
      >
        <a
          class="hr-pill-btn"
          target="_blank"
          rel="noopener"
          href="https://github.com/Ground-Zerro/Phobos"
        >
          <span>PhobosWG</span>
          <span
            v-if="globalStore.information?.currentRelease"
            class="font-mono text-[11px] text-ink-3"
          >
            {{ globalStore.information.currentRelease }}
          </span>
        </a>
        <a
          class="hr-pill-btn"
          target="_blank"
          rel="noopener"
          href="https://boosty.to/ground_zerro"
        >
          {{ $t('layout.donate') }}
        </a>
      </div>

      <p
        class="text-center text-[11.5px] leading-relaxed text-ink-3 lg:text-right"
      >
        <a
          class="text-ink-2 transition-colors hover:text-accent-ink hover:underline"
          target="_blank"
          rel="noopener"
          href="https://github.com/Ground-Zerro/Phobos"
          >Phobos</a
        >
        <template v-if="globalStore.information?.currentRelease">
          ({{ globalStore.information.currentRelease }})</template
        >
        - secure WireGuard VPN with traffic obfuscation © {{ phobosYears }} by
        Ground_Zerro ·
        <a
          class="text-ink-2 transition-colors hover:text-accent-ink hover:underline"
          target="_blank"
          rel="noopener"
          href="https://boosty.to/ground_zerro"
          >{{ $t('layout.donate') }}</a
        >
        <br />
        based on
        <a
          class="text-ink-2 transition-colors hover:text-accent-ink hover:underline"
          target="_blank"
          rel="noopener"
          href="https://github.com/wg-easy/wg-easy"
          >WireGuard Easy</a
        >
        © 2021-{{ currentYear }} by
        <a
          class="text-ink-2 transition-colors hover:text-accent-ink hover:underline"
          target="_blank"
          rel="noopener"
          href="https://emile.nl/?ref=wg-easy"
          >Emile Nijssen</a
        >
        is licensed under
        <a
          class="text-ink-2 transition-colors hover:text-accent-ink hover:underline"
          target="_blank"
          rel="noopener"
          href="https://opensource.org/license/agpl-v3"
          >AGPL-3.0-only</a
        >
        ·
        <a
          class="text-ink-2 transition-colors hover:text-accent-ink hover:underline"
          target="_blank"
          rel="noopener"
          href="https://github.com/wg-easy/wg-easy#donate"
          >{{ $t('layout.donate') }}</a
        >
        <br />
        and
        <a
          class="text-ink-2 transition-colors hover:text-accent-ink hover:underline"
          target="_blank"
          rel="noopener"
          href="https://github.com/ClusterM/wg-obfuscator"
          >wg-obfuscator</a
        >,
        <a
          class="text-ink-2 transition-colors hover:text-accent-ink hover:underline"
          target="_blank"
          rel="noopener"
          href="https://github.com/ClusterM/wg-obfuscator-android"
          >wg-obfuscator-android</a
        >
        © {{ obfuscatorYears }} by ClusterM licensed under GNU General Public
        License v3.0 ·
        <a
          class="text-ink-2 transition-colors hover:text-accent-ink hover:underline"
          target="_blank"
          rel="noopener"
          href="https://boosty.to/cluster"
          >{{ $t('layout.donate') }}</a
        >
      </p>
    </div>
  </footer>
</template>

<script lang="ts" setup>
const globalStore = useGlobalStore();
const currentYear = new Date().getFullYear();
const phobosYears = currentYear === 2026 ? '2026' : `2026-${currentYear}`;
const obfuscatorYears = currentYear === 2025 ? '2025' : `2025-${currentYear}`;
</script>
