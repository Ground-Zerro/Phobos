<template>
  <main v-if="data">
    <div
      v-if="!data.registered"
      class="hr-subcard flex flex-col items-start gap-4 p-5 sm:p-6"
    >
      <div class="flex items-center gap-3">
        <span
          class="flex h-10 w-10 shrink-0 items-center justify-center rounded-hr-s border border-accent-line bg-accent-soft text-accent-ink"
        >
          <IconsGlobe class="size-5" />
        </span>
        <h3 class="text-base font-semibold text-ink-1">
          {{ $t('admin.warp.title') }}
        </h3>
      </div>
      <p class="text-sm leading-relaxed text-ink-3">
        {{ $t('admin.warp.intro') }}
      </p>
      <BaseButton variant="primary" type="button" @click="register">
        {{ $t('admin.warp.register') }}
      </BaseButton>
    </div>

    <FormElement v-else @submit.prevent="() => {}">
      <FormGroup>
        <FormHeading>{{ $t('admin.warp.status') }}</FormHeading>
        <div class="flex items-center">
          <FormLabel for="connection">
            {{ $t('admin.warp.connection') }}
          </FormLabel>
        </div>
        <div
          id="connection"
          class="flex flex-wrap items-center justify-between gap-2.5"
        >
          <div class="flex items-center gap-1.5">
            <template v-if="!egressActive">
              <span class="hr-pill hr-pill-warn">
                <span class="hr-status-dot hr-status-dot-warn" />
                {{ $t('admin.warp.notActiveEgress') }}
              </span>
              <BaseTooltip :text="$t('admin.warp.notActiveEgressTip')">
                <IconsInfo class="size-4" />
              </BaseTooltip>
            </template>
            <template v-else>
              <span class="hr-pill" :class="data.online ? 'hr-pill-ok' : ''">
                <span
                  class="hr-status-dot"
                  :class="
                    data.online
                      ? 'hr-status-dot-ok motion-safe:animate-pulse'
                      : ''
                  "
                />
                {{
                  data.online
                    ? $t('admin.warp.online')
                    : $t('admin.warp.offline')
                }}
              </span>
            </template>
          </div>

          <BaseButton
            variant="accent"
            size="sm"
            type="button"
            :disabled="!egressActive || checking"
            @click="checkNow"
          >
            {{
              checking ? $t('admin.warp.checking') : $t('admin.warp.checkNow')
            }}
          </BaseButton>
        </div>

        <FormInfoField
          id="deviceId"
          :label="$t('admin.warp.deviceId')"
          :data="data.deviceId"
        />
        <FormInfoField
          id="addressV4"
          :label="$t('admin.warp.addressV4')"
          :data="data.addressV4"
        />
        <FormInfoField
          id="addressV6"
          :label="$t('admin.warp.addressV6')"
          :data="data.addressV6"
        />
        <FormInfoField
          id="endpoint"
          :label="$t('admin.warp.endpoint')"
          :data="data.endpoint"
        />
      </FormGroup>

      <FormGroup>
        <FormHeading>{{ $t('admin.warp.license') }}</FormHeading>
        <FormTextField
          id="license"
          v-model="license"
          :label="$t('admin.warp.licenseKey')"
          :description="$t('admin.warp.licenseKeyDesc')"
          :placeholder="
            data.hasLicense
              ? $t('admin.warp.licenseSet')
              : $t('admin.warp.licenseUnset')
          "
        />
        <div class="col-span-full flex justify-end pt-1">
          <BaseButton variant="accent" type="button" @click="applyLicense">
            {{ $t('admin.warp.applyLicense') }}
          </BaseButton>
        </div>
      </FormGroup>

      <FormGroup>
        <FormHeading>{{ $t('admin.warp.autoRotate') }}</FormHeading>
        <FormNumberField
          id="interval"
          v-model="interval"
          :label="$t('admin.warp.intervalDays')"
          :description="$t('admin.warp.intervalDaysDesc')"
        />
        <div class="col-span-full flex justify-end pt-1">
          <BaseButton variant="primary" type="button" @click="saveInterval">
            {{ $t('form.save') }}
          </BaseButton>
        </div>
      </FormGroup>

      <div
        class="hr-subcard flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
      >
        <div class="flex flex-wrap items-center gap-2.5">
          <BaseButton variant="fill" type="button" @click="changeIp">
            {{ $t('admin.warp.changeIp') }}
          </BaseButton>
          <BaseButton variant="fill" type="button" @click="importOpen = true">
            {{ $t('admin.warp.importConfig') }}
          </BaseButton>
        </div>

        <BaseButton variant="danger-outline" type="button" @click="remove">
          <IconsTrash class="size-4" />
          <span>{{ $t('admin.warp.delete') }}</span>
        </BaseButton>
      </div>
    </FormElement>

    <WarpImportDialog v-model:open="importOpen" @success="resetForm" />
  </main>
</template>

<script setup lang="ts">
const { t } = useI18n();

const { data, revert } = useEditable(
  await useFetch(`/api/admin/warp`, { method: 'get' })
);

const toast = useToast();

const license = ref('');
const interval = ref(data.value?.updateIntervalDays ?? 0);
const importOpen = ref(false);
const checking = ref(false);

const egressActive = computed(() => data.value?.egressMode === 'warp');

async function resetForm() {
  await revert();
  license.value = '';
  interval.value = data.value?.updateIntervalDays ?? 0;
}

async function checkNow() {
  if (checking.value || !egressActive.value) {
    return;
  }
  checking.value = true;
  try {
    const res = await $fetch('/api/admin/warp/check', { method: 'post' });
    toast.showToast(
      res.online
        ? { type: 'success', message: t('admin.warp.checkOnline') }
        : { type: 'error', message: t('admin.warp.checkOffline') }
    );
    await revert();
  } catch (e) {
    toast.showToast({
      type: 'error',
      message: toErrorMessage(e, t('admin.warp.checkOffline')),
    });
  } finally {
    checking.value = false;
  }
}

const statusPoll = ref<NodeJS.Timeout | null>(null);

onMounted(() => {
  statusPoll.value = setInterval(() => {
    if (data.value?.registered) {
      revert().catch(console.error);
    }
  }, 5000);
});

onUnmounted(() => {
  if (statusPoll.value !== null) {
    clearInterval(statusPoll.value);
    statusPoll.value = null;
  }
});

const _register = useSubmit(
  `/api/admin/warp/register`,
  { method: 'post' },
  { revert: resetForm, successMsg: t('admin.warp.registerSuccess') }
);

const _applyLicense = useSubmit(
  `/api/admin/warp/license`,
  { method: 'post' },
  { revert: resetForm, successMsg: t('admin.warp.licenseSuccess') }
);

const _saveInterval = useSubmit(
  `/api/admin/warp/interval`,
  { method: 'post' },
  { revert: resetForm }
);

const _changeIp = useSubmit(
  `/api/admin/warp/change-ip`,
  { method: 'post' },
  { revert: resetForm, successMsg: t('admin.warp.changeIpSuccess') }
);

const _remove = useSubmit(
  `/api/admin/warp`,
  { method: 'delete' },
  { revert: resetForm, successMsg: t('admin.warp.deleteSuccess') }
);

function register() {
  return _register(undefined);
}

function applyLicense() {
  return _applyLicense({ license: license.value });
}

function saveInterval() {
  return _saveInterval({ updateIntervalDays: interval.value });
}

function changeIp() {
  return _changeIp(undefined);
}

function remove() {
  return _remove(undefined);
}
</script>
