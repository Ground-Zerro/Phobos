<template>
  <main v-if="data" class="flex flex-col gap-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <NuxtLink
        to="/"
        class="inline-flex items-center gap-1.5 rounded-hr-xs px-2.5 py-1.5 text-[13px] font-semibold text-ink-3 no-underline transition-colors hover:bg-surface-3 hover:text-ink-1"
      >
        <IconsChevronLeft class="size-4" />
        <span>{{ $t('pages.clients') }}</span>
      </NuxtLink>

      <div class="flex flex-wrap items-center gap-2">
        <ClientsConfigDialog
          :client-id="data.id"
          :has-socks5="selectedPresetMode === 'SOCKS5'"
        >
          <BaseButton variant="fill" size="sm" as="span">
            <IconsDocument class="size-4" />
            <span>{{ $t('client.viewConfig') }}</span>
          </BaseButton>
        </ClientsConfigDialog>
      </div>
    </div>

    <Panel>
      <PanelHead>
        <PanelHeadTitle class="flex-wrap">
          <span class="min-w-0 truncate">{{ data.name }}</span>
          <span
            class="hr-pill shrink-0"
            :class="
              selectedPresetMode === 'SOCKS5' ? 'hr-pill-accent' : 'hr-pill-ok'
            "
          >
            {{ selectedPresetMode === 'SOCKS5' ? 'SOCKS5' : 'WireGuard' }}
          </span>
          <span
            class="hr-pill shrink-0"
            :class="data.enabled ? 'hr-pill-ok' : ''"
          >
            <span
              class="hr-status-dot"
              :class="data.enabled ? 'hr-status-dot-ok' : ''"
            />
            {{ data.enabled ? $t('client.enabled') : $t('general.disabled') }}
          </span>
        </PanelHeadTitle>
      </PanelHead>
      <PanelBody>
        <FormElement @submit.prevent="submit">
          <FormGroup>
            <FormHeading>
              {{ $t('form.sectionGeneral') }}
            </FormHeading>
            <FormTextField
              id="name"
              v-model="data.name"
              :label="$t('general.name')"
            />
            <FormSwitchField
              id="enabled"
              v-model="data.enabled"
              :label="$t('client.enabled')"
            />
            <FormDateField
              id="expiresAt"
              v-model="data.expiresAt"
              :description="$t('client.expireDateDesc')"
              :label="$t('client.expireDate')"
            />
          </FormGroup>

          <FormGroup>
            <FormHeading>{{ $t('client.address') }}</FormHeading>
            <FormTextField
              id="ipv4Address"
              v-model="data.ipv4Address"
              label="IPv4"
            />
            <FormTextField
              id="ipv6Address"
              v-model="data.ipv6Address"
              label="IPv6"
            />
            <FormInfoField
              id="endpoint"
              :data="data.endpoint ?? $t('client.notConnected')"
              :label="$t('client.endpoint')"
              :description="$t('client.endpointDesc')"
            />
          </FormGroup>

          <FormGroup>
            <FormHeading :description="$t('client.presetDesc')">
              {{ $t('client.preset') }}
            </FormHeading>
            <ClientsPresetSelect
              id="presetId"
              v-model="data.presetId"
              :presets="selectable"
            />
            <template
              v-if="
                selectedPresetMode === 'SOCKS5' &&
                data.socks5Login &&
                data.socks5Password
              "
            >
              <FormInfoField
                id="socks5Login"
                :data="data.socks5Login"
                :label="$t('client.socks5Login')"
              />
              <FormInfoField
                id="socks5Password"
                :data="data.socks5Password"
                :label="$t('client.socks5Password')"
              />
              <p
                class="col-span-full rounded-hr-s border border-accent-line bg-accent-soft px-3.5 py-2.5 text-xs leading-relaxed text-accent-ink"
              >
                {{ $t('client.socks5CredentialsHint') }}
              </p>
            </template>
          </FormGroup>

          <FormGroup>
            <FormHeading :description="$t('client.allowedIpsDesc')">
              {{ $t('general.allowedIps') }}
            </FormHeading>
            <FormArrayField
              v-model="data.allowedIps"
              nullable
              name="allowedIps"
            />
          </FormGroup>

          <FormGroup>
            <FormHeading :description="$t('client.serverAllowedIpsDesc')">
              {{ $t('client.serverAllowedIps') }}
            </FormHeading>
            <FormArrayField
              v-model="data.serverAllowedIps"
              name="serverAllowedIps"
            />
          </FormGroup>

          <FormGroup v-if="globalStore.information?.firewallEnabled">
            <FormHeading :description="$t('client.firewallIpsDesc')">
              {{ $t('client.firewallIps') }}
            </FormHeading>
            <FormArrayField
              v-model="data.firewallIps"
              nullable
              name="firewallIps"
            />
          </FormGroup>

          <FormGroup>
            <FormHeading :description="$t('client.dnsDesc')">
              {{ $t('general.dns') }}
            </FormHeading>
            <FormArrayField v-model="data.dns" nullable name="dns" />
          </FormGroup>

          <FormGroup>
            <FormHeading>{{ $t('form.sectionAdvanced') }}</FormHeading>
            <FormNumberField
              id="mtu"
              v-model="data.mtu"
              :description="$t('client.mtuDesc')"
              :label="$t('general.mtu')"
            />
            <FormNumberField
              id="persistentKeepalive"
              v-model="data.persistentKeepalive"
              :description="$t('client.persistentKeepaliveDesc')"
              :label="$t('general.persistentKeepalive')"
            />
          </FormGroup>

          <FormGroup>
            <FormHeading :description="$t('client.hooksDescription')">
              {{ $t('client.hooks') }}
            </FormHeading>
            <FormTextArea
              id="PreUp"
              v-model="data.preUp"
              :description="$t('client.hooksLeaveEmpty')"
              :label="$t('hooks.preUp')"
            />
            <FormTextArea
              id="PostUp"
              v-model="data.postUp"
              :description="$t('client.hooksLeaveEmpty')"
              :label="$t('hooks.postUp')"
            />
            <FormTextArea
              id="PreDown"
              v-model="data.preDown"
              :description="$t('client.hooksLeaveEmpty')"
              :label="$t('hooks.preDown')"
            />
            <FormTextArea
              id="PostDown"
              v-model="data.postDown"
              :description="$t('client.hooksLeaveEmpty')"
              :label="$t('hooks.postDown')"
            />
          </FormGroup>

          <div
            class="hr-subcard flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
          >
            <div class="flex flex-wrap items-center gap-2.5">
              <BaseButton variant="primary" type="submit">
                {{ $t('form.save') }}
              </BaseButton>
              <BaseButton variant="ghost" type="button" @click="revert">
                {{ $t('form.revert') }}
              </BaseButton>
              <ClientsConfigDialog
                :client-id="data.id"
                :has-socks5="selectedPresetMode === 'SOCKS5'"
              >
                <BaseButton variant="fill" as="span">
                  {{ $t('client.viewConfig') }}
                </BaseButton>
              </ClientsConfigDialog>
            </div>

            <ClientsDeleteDialog
              :client-name="data.name"
              @delete="deleteClient"
            >
              <BaseButton variant="danger-outline" as="span">
                <IconsTrash class="size-4" />
                <span>{{ $t('client.delete') }}</span>
              </BaseButton>
            </ClientsDeleteDialog>
          </div>
        </FormElement>
      </PanelBody>
    </Panel>
  </main>
</template>

<script lang="ts" setup>
const globalStore = useGlobalStore();

const route = useRoute();
const id = route.params.id as string;

const { data, revert } = useEditable(
  await useFetch(`/api/client/${id}`, { method: 'get' })
);

const { selectable, modeOf } = await usePresetSummaries();
const selectedPresetMode = computed(
  () =>
    modeOf(data.value?.presetId ?? null) ??
    data.value?.preset.mode ??
    'WIREGUARD'
);

const _submit = useSubmit(
  `/api/client/${id}`,
  {
    method: 'post',
  },
  {
    revert: async (success) => {
      if (success) {
        await navigateTo('/');
      } else {
        await revert();
      }
    },
  }
);

function submit() {
  return _submit(data.value);
}

const _deleteClient = useSubmit(
  `/api/client/${id}`,
  {
    method: 'delete',
  },
  {
    revert: async () => {
      await navigateTo('/');
    },
  }
);

function deleteClient() {
  return _deleteClient(undefined);
}
</script>
