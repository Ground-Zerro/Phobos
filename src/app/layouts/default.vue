<template>
  <div class="hr-theme-surface flex min-h-dvh flex-col bg-canvas text-ink-1">
    <template v-if="loggedIn">
      <header
        class="hr-theme-surface sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-line bg-canvas/95 px-3 backdrop-blur sm:gap-3 sm:px-7"
      >
        <HeaderLogo />

        <div class="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <HeaderChartToggle />
          <HeaderLangSelector />
          <HeaderThemeSwitch />
          <UiUserMenu />
        </div>
      </header>

      <div class="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav
          :aria-label="$t('layout.primaryNav')"
          class="hr-theme-surface sticky top-16 z-20 flex shrink-0 flex-row items-center justify-around gap-1 border-b border-line bg-canvas/95 px-2 py-1.5 backdrop-blur md:static md:w-[100px] md:flex-col md:justify-start md:gap-1.5 md:border-b-0 md:border-r md:px-0 md:py-5"
        >
          <NuxtLink
            to="/"
            class="hr-nav-item max-md:h-[52px] max-md:w-auto max-md:min-w-0 max-md:flex-1 max-md:px-1"
            :class="{ 'hr-nav-item-active': isClientsRoute }"
            :aria-current="isClientsRoute ? 'page' : undefined"
          >
            <IconsUsers class="size-[21px] shrink-0" />
            <span
              class="w-full truncate text-center text-[10.5px] font-semibold md:max-w-[82px]"
            >
              {{ $t('pages.clients') }}
            </span>
          </NuxtLink>

          <NuxtLink
            v-if="canAdmin"
            to="/admin"
            class="hr-nav-item max-md:h-[52px] max-md:w-auto max-md:min-w-0 max-md:flex-1 max-md:px-1"
            :class="{ 'hr-nav-item-active': isAdminRoute }"
            :aria-current="isAdminRoute ? 'page' : undefined"
          >
            <IconsSettings class="size-[21px] shrink-0" />
            <span
              class="w-full truncate text-center text-[10.5px] font-semibold md:max-w-[82px]"
            >
              {{ $t('pages.admin.panel') }}
            </span>
          </NuxtLink>

          <NuxtLink
            to="/me"
            class="hr-nav-item max-md:h-[52px] max-md:w-auto max-md:min-w-0 max-md:flex-1 max-md:px-1"
            :class="{ 'hr-nav-item-active': isMeRoute }"
            :aria-current="isMeRoute ? 'page' : undefined"
          >
            <IconsUserCircle class="size-[21px] shrink-0" />
            <span
              class="w-full truncate text-center text-[10.5px] font-semibold md:max-w-[82px]"
            >
              {{ $t('pages.me') }}
            </span>
          </NuxtLink>

          <button
            type="button"
            class="hr-nav-item hr-nav-item-danger mt-auto hidden md:flex"
            :title="$t('general.logout')"
            @click="logout"
          >
            <IconsLogout class="size-[21px] shrink-0" />
            <span class="max-w-[78px] truncate text-[10.5px] font-semibold">
              {{ $t('general.logout') }}
            </span>
          </button>
        </nav>

        <div class="min-w-0 flex-1 px-4 py-5 sm:px-7 sm:py-7 lg:px-9">
          <div
            :key="pageTransitionKey"
            class="hr-page-enter mx-auto w-full max-w-[1140px]"
          >
            <slot />
          </div>
        </div>
      </div>

      <UiFooter />
    </template>

    <template v-else>
      <header
        class="hr-theme-surface flex items-center justify-end gap-2 px-4 py-4 sm:px-7"
      >
        <HeaderLangSelector />
        <HeaderThemeSwitch />
      </header>
      <div
        :key="route.path"
        class="hr-page-enter flex flex-1 flex-col justify-center px-4 pb-10"
      >
        <slot />
      </div>
      <UiFooter />
    </template>
  </div>
</template>

<script setup lang="ts">
const route = useRoute();
const authStore = useAuthStore();

const loggedIn = computed(() => route.path !== '/login');

const canAdmin = computed(
  () =>
    Boolean(authStore.userData) &&
    hasPermissions(authStore.userData!, 'admin', 'any')
);

const isClientsRoute = computed(
  () => route.path === '/' || route.path.startsWith('/clients')
);
const isAdminRoute = computed(() => route.path.startsWith('/admin'));
const isMeRoute = computed(() => route.path === '/me');
const pageTransitionKey = computed(() =>
  isAdminRoute.value ? '/admin' : route.path
);

const logout = useLogout();
</script>
