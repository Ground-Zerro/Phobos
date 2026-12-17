<template>
  <main class="mx-auto w-full max-w-[400px]">
    <div class="hr-panel p-7 sm:p-8">
      <div class="mb-6 flex flex-col items-center gap-3 text-center">
        <div
          class="flex h-14 w-14 items-center justify-center rounded-hr-m border border-line bg-surface-2 p-2.5 shadow-card"
        >
          <img
            src="/logo.png"
            alt="PhobosWG"
            class="h-full w-full object-contain"
          />
        </div>
        <h1 class="text-[26px] font-bold tracking-tight text-ink-1">
          Phobos<span class="text-accent-ink">WG</span>
        </h1>
      </div>

      <form class="flex flex-col gap-4" @submit.prevent="submit">
        <div class="flex flex-col gap-1.5">
          <label
            for="login-username"
            class="text-[13px] font-semibold text-ink-2"
          >
            {{ $t('general.username') }}
          </label>
          <BaseInput
            id="login-username"
            v-model="username"
            type="text"
            :placeholder="$t('general.username')"
            autocomplete="username"
            autofocus
            name="username"
            required
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <label
            for="login-password"
            class="text-[13px] font-semibold text-ink-2"
          >
            {{ $t('general.password') }}
          </label>
          <div class="relative flex items-center">
            <BaseInput
              id="login-password"
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              name="password"
              :placeholder="$t('general.password')"
              autocomplete="current-password"
              class="pr-10"
              required
            />
            <button
              type="button"
              class="hr-icon-action absolute right-1.5 h-7 w-7 min-w-7"
              :aria-label="
                showPassword
                  ? $t('general.hidePassword')
                  : $t('general.showPassword')
              "
              :title="
                showPassword
                  ? $t('general.hidePassword')
                  : $t('general.showPassword')
              "
              :aria-pressed="showPassword"
              @click="showPassword = !showPassword"
            >
              <IconsEyeSlash v-if="showPassword" class="size-4" />
              <IconsEye v-else class="size-4" />
            </button>
          </div>
        </div>

        <Transition name="hr-expand">
          <div v-if="totpRequired" class="hr-expand-wrap">
            <div class="hr-expand-inner flex flex-col gap-1.5">
              <label
                for="login-totp"
                class="text-[13px] font-semibold text-ink-2"
              >
                {{ $t('general.2faCode') }}
              </label>
              <BaseInput
                id="login-totp"
                v-model="totp"
                type="text"
                name="totp"
                :placeholder="$t('general.2faCode')"
                autocomplete="one-time-code"
                inputmode="numeric"
                maxlength="6"
                pattern="\d{6}"
                class="text-center font-mono tracking-[0.25em]"
              />
            </div>
          </div>
        </Transition>

        <BaseButton
          variant="primary"
          size="lg"
          type="submit"
          class="mt-1 w-full"
          :disabled="!password || !username || authenticating"
        >
          <IconsLoading v-if="authenticating" class="size-5 animate-spin" />
          <span v-else>{{ $t('login.signIn') }}</span>
        </BaseButton>
      </form>
    </div>
  </main>
</template>

<script setup lang="ts">
import type { TypedInternalResponse } from 'nitropack/types';

type SessionResponse = TypedInternalResponse<'/api/session', unknown, 'post'>;

const toast = useToast();
const { t } = useI18n();

onMounted(() => {
  useClientsStore().reset();
});

const authenticating = ref(false);
const showPassword = ref(false);
const username = ref<string>('');
const password = ref<string>('');
const totpRequired = ref(false);
const totp = ref<string>('');

const _submit = useSubmit<SessionResponse>(
  '/api/session',
  {
    method: 'post',
  },
  {
    revert: async (success, data) => {
      if (success) {
        if (data?.status === 'success') {
          useClientsStore().reset();
          await navigateTo('/');
        } else if (data?.status === 'TOTP_REQUIRED') {
          authenticating.value = false;
          totpRequired.value = true;
          toast.showToast({
            title: t('general.2fa'),
            message: t('login.2faRequired'),
            type: 'error',
          });
          return;
        } else if (data?.status === 'INVALID_TOTP_CODE') {
          authenticating.value = false;
          totp.value = '';
          toast.showToast({
            title: t('general.2fa'),
            message: t('login.2faWrong'),
            type: 'error',
          });
          return;
        }
      }
      authenticating.value = false;
      password.value = '';
    },
    noSuccessToast: true,
  }
);

async function submit() {
  if (!username.value || !password.value || authenticating.value) return;

  authenticating.value = true;

  return _submit({
    username: username.value,
    password: password.value,
    totpCode: totpRequired.value ? totp.value : undefined,
  });
}
</script>
