<template>
  <main class="flex flex-col gap-5">
    <Panel>
      <PanelHead>
        <PanelHeadTitle>
          <IconsUserCircle class="size-5 text-accent-ink" />
          <span>{{ $t('pages.me') }}</span>
          <span
            v-if="authStore.userData?.username"
            class="hr-pill font-mono text-[11px]"
          >
            @{{ authStore.userData.username }}
          </span>
        </PanelHeadTitle>
      </PanelHead>
      <PanelBody class="flex flex-col gap-5">
        <FormElement @submit.prevent="submit">
          <FormGroup>
            <FormHeading>{{ $t('form.sectionGeneral') }}</FormHeading>
            <FormTextField
              id="name"
              v-model="name"
              :label="$t('general.name')"
            />
            <FormNullTextField
              id="email"
              v-model="email"
              :label="$t('user.email')"
            />
            <div class="col-span-full flex justify-end pt-1">
              <BaseButton variant="primary" type="submit">
                {{ $t('form.save') }}
              </BaseButton>
            </div>
          </FormGroup>
        </FormElement>

        <FormElement @submit.prevent="updatePassword">
          <FormGroup>
            <FormHeading>{{ $t('general.password') }}</FormHeading>
            <FormPasswordField
              id="current-password"
              v-model="currentPassword"
              autocomplete="current-password"
              :label="$t('me.currentPassword')"
            />
            <FormPasswordField
              id="new-password"
              v-model="newPassword"
              autocomplete="new-password"
              :label="$t('general.newPassword')"
            />
            <FormPasswordField
              id="confirm-password"
              v-model="confirmPassword"
              autocomplete="new-password"
              :label="$t('general.confirmPassword')"
            />
            <div class="col-span-full flex justify-end pt-1">
              <BaseButton variant="accent" type="submit">
                {{ $t('general.updatePassword') }}
              </BaseButton>
            </div>
          </FormGroup>
        </FormElement>

        <FormElement @submit.prevent>
          <FormGroup>
            <div
              class="col-span-full mb-1 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5"
            >
              <h3 class="text-[15px] font-semibold tracking-tight text-ink-1">
                {{ $t('general.2fa') }}
              </h3>
              <span
                class="hr-pill"
                :class="authStore.userData?.totpVerified ? 'hr-pill-ok' : ''"
              >
                <span
                  class="hr-status-dot"
                  :class="
                    authStore.userData?.totpVerified ? 'hr-status-dot-ok' : ''
                  "
                />
                {{
                  authStore.userData?.totpVerified
                    ? $t('client.enabled')
                    : $t('general.disabled')
                }}
              </span>
            </div>

            <div
              v-if="!authStore.userData?.totpVerified && !twofa"
              class="col-span-full flex flex-col items-start gap-3"
            >
              <BaseButton variant="accent" type="button" @click="setup2fa">
                {{ $t('me.enable2fa') }}
              </BaseButton>
            </div>

            <Transition name="hr-expand">
              <div
                v-if="!authStore.userData?.totpVerified && twofa"
                class="hr-expand-wrap col-span-full"
              >
                <div class="hr-expand-inner flex flex-col gap-4">
                  <p class="text-[13px] leading-relaxed text-ink-3">
                    {{ $t('me.enable2faDesc') }}
                  </p>

                  <div
                    class="w-fit rounded-hr-m border border-line bg-white p-3.5 shadow-card"
                  >
                    <img
                      :src="twofa.qrcode"
                      alt="2FA QR Code"
                      class="h-40 w-40 object-contain"
                    />
                  </div>

                  <div
                    class="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-[minmax(190px,1fr)_minmax(0,1.45fr)] md:items-center"
                  >
                    <FormInfoField
                      id="2fakey"
                      :data="twofa.key"
                      :label="$t('me.2faKey')"
                    />
                    <p class="col-span-full text-xs text-ink-3">
                      {{ $t('me.2faCodeDesc') }}
                    </p>
                    <FormTextField
                      id="2facode"
                      v-model="code"
                      :label="$t('general.2faCode')"
                    />
                  </div>

                  <div class="flex justify-end">
                    <BaseButton
                      variant="primary"
                      type="button"
                      @click="enable2fa"
                    >
                      {{ $t('me.enable2fa') }}
                    </BaseButton>
                  </div>
                </div>
              </div>
            </Transition>

            <div
              v-if="authStore.userData?.totpVerified"
              class="col-span-full flex flex-col gap-3"
            >
              <p class="text-[13px] leading-relaxed text-ink-3">
                {{ $t('me.disable2faDesc') }}
              </p>
              <div
                class="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-[minmax(190px,1fr)_minmax(0,1.45fr)] md:items-center"
              >
                <FormPasswordField
                  id="2fapassword"
                  v-model="disable2faPassword"
                  :label="$t('me.currentPassword')"
                  autocomplete="current-password"
                />
              </div>
              <div class="flex justify-end">
                <BaseButton
                  variant="danger-outline"
                  type="button"
                  @click="disable2fa"
                >
                  {{ $t('me.disable2fa') }}
                </BaseButton>
              </div>
            </div>
          </FormGroup>
        </FormElement>
      </PanelBody>
    </Panel>
  </main>
</template>

<script setup lang="ts">
import type { TypedInternalResponse } from 'nitropack/types';
import { encodeQR } from 'qr';

type TotpResponse = TypedInternalResponse<'/api/me/totp', unknown, 'post'>;

const authStore = useAuthStore();

const name = ref(authStore.userData?.name);
const email = ref(authStore.userData?.email);

const _submit = useSubmit(
  `/api/me`,
  {
    method: 'post',
  },
  {
    revert: () => {
      return authStore.update();
    },
  }
);

function submit() {
  return _submit({ name: name.value, email: email.value });
}

const currentPassword = ref('');
const newPassword = ref('');
const confirmPassword = ref('');

const _updatePassword = useSubmit(
  `/api/me/password`,
  {
    method: 'post',
  },
  {
    revert: async () => {
      currentPassword.value = '';
      newPassword.value = '';
      confirmPassword.value = '';
    },
  }
);

function updatePassword() {
  return _updatePassword({
    currentPassword: currentPassword.value,
    newPassword: newPassword.value,
    confirmPassword: confirmPassword.value,
  });
}

const twofa = ref<{ key: string; qrcode: string } | null>(null);

const _setup2fa = useSubmit<TotpResponse>(
  `/api/me/totp`,
  {
    method: 'post',
  },
  {
    revert: async (success, data) => {
      if (success && data?.type === 'setup') {
        const qrcode = encodeQR(data.uri, 'svg', {
          ecc: 'high',
          scale: 4,
          encoding: 'byte',
        });
        const svg = new Blob([qrcode], { type: 'image/svg+xml' });
        twofa.value = { key: data.key, qrcode: URL.createObjectURL(svg) };
      }
    },
  }
);

async function setup2fa() {
  return _setup2fa({
    type: 'setup',
  });
}

const code = ref<string>('');

const _enable2fa = useSubmit<TotpResponse>(
  `/api/me/totp`,
  {
    method: 'post',
  },
  {
    revert: async (success, data) => {
      if (success && data?.type === 'created') {
        authStore.update();
        twofa.value = null;
        code.value = '';
      }
    },
  }
);

async function enable2fa() {
  return _enable2fa({
    type: 'create',
    code: code.value,
  });
}

const disable2faPassword = ref('');

const _disable2fa = useSubmit<TotpResponse>(
  `/api/me/totp`,
  {
    method: 'post',
  },
  {
    revert: async (success, data) => {
      if (success && data?.type === 'deleted') {
        authStore.update();
        disable2faPassword.value = '';
      }
    },
  }
);

async function disable2fa() {
  return _disable2fa({
    type: 'delete',
    currentPassword: disable2faPassword.value,
  });
}
</script>
