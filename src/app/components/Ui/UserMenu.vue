<template>
  <DropdownMenuRoot v-model:open="toggleState">
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        :aria-label="menuLabel"
        class="inline-flex h-[38px] items-center gap-2 rounded-full border border-line bg-surface-1 pl-1 pr-3 text-xs font-semibold text-ink-2 transition-all duration-150 hover:border-line-strong hover:bg-surface-3 hover:text-ink-1 motion-safe:active:scale-[0.98]"
      >
        <BaseAvatar
          aria-hidden="true"
          class="h-7 w-7 border-0 bg-accent-soft text-accent-ink"
        >
          {{ fallbackName }}
        </BaseAvatar>
        <span class="max-w-[110px] truncate max-sm:hidden">
          {{ authStore.userData?.name }}
        </span>
      </button>
    </DropdownMenuTrigger>

    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end"
        :side-offset="8"
        class="hr-popover z-[950] w-56 overflow-hidden rounded-hr-m border border-line bg-surface-1 p-1.5 text-ink-2 shadow-popover"
      >
        <div class="border-b border-line px-3 py-2.5">
          <div class="truncate text-[13px] font-semibold text-ink-1">
            {{ authStore.userData?.name }}
          </div>
          <div class="truncate font-mono text-[11.5px] text-ink-3">
            @{{ authStore.userData?.username }}
          </div>
        </div>

        <div class="py-1">
          <DropdownMenuItem as-child>
            <NuxtLink
              to="/"
              class="flex items-center gap-2.5 rounded-hr-xs px-3 py-2 text-[13px] font-medium text-ink-2 outline-none transition-colors hover:bg-surface-3 hover:text-ink-1"
            >
              <IconsUsers class="size-4 text-ink-3" />
              <span>{{ $t('pages.clients') }}</span>
            </NuxtLink>
          </DropdownMenuItem>
          <DropdownMenuItem as-child>
            <NuxtLink
              to="/me"
              class="flex items-center gap-2.5 rounded-hr-xs px-3 py-2 text-[13px] font-medium text-ink-2 outline-none transition-colors hover:bg-surface-3 hover:text-ink-1"
            >
              <IconsUserCircle class="size-4 text-ink-3" />
              <span>{{ $t('pages.me') }}</span>
            </NuxtLink>
          </DropdownMenuItem>
          <DropdownMenuItem
            v-if="
              authStore.userData &&
              hasPermissions(authStore.userData, 'admin', 'any')
            "
            as-child
          >
            <NuxtLink
              to="/admin"
              class="flex items-center gap-2.5 rounded-hr-xs px-3 py-2 text-[13px] font-medium text-ink-2 outline-none transition-colors hover:bg-surface-3 hover:text-ink-1"
            >
              <IconsSettings class="size-4 text-ink-3" />
              <span>{{ $t('pages.admin.panel') }}</span>
            </NuxtLink>
          </DropdownMenuItem>
        </div>

        <div class="border-t border-line pt-1">
          <DropdownMenuItem as-child>
            <button
              type="button"
              class="flex w-full items-center gap-2.5 rounded-hr-xs px-3 py-2 text-[13px] font-medium text-danger-ink outline-none transition-colors hover:bg-danger-soft"
              @click.prevent="submit"
            >
              <IconsLogout class="size-4" />
              <span>{{ $t('general.logout') }}</span>
            </button>
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<script setup lang="ts">
const authStore = useAuthStore();
const { t } = useI18n();
const toggleState = ref(false);
const submit = useLogout();

const menuLabel = computed(() =>
  authStore.userData?.name
    ? `${t('layout.accountMenu')}: ${authStore.userData.name}`
    : t('layout.accountMenu')
);

const fallbackName = computed(() => {
  return authStore.userData?.name
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase())
    .slice(0, 2)
    .join('');
});
</script>
