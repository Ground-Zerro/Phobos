<template>
  <main v-if="data">
    <FormElement @submit.prevent="submit">
      <FormGroup>
        <FormHeading>{{ $t('admin.config.connection') }}</FormHeading>
        <FormFieldHeader
          id="host"
          :label="$t('general.host')"
          :description="$t('admin.config.hostDesc')"
        />
        <BaseInput
          id="host"
          v-model.trim="data.host"
          name="host"
          type="text"
          class="font-mono"
          placeholder="vpn.example.com"
        />
      </FormGroup>

      <FormGroup>
        <FormHeading :description="$t('admin.config.allowedIpsDesc')">
          {{ $t('general.allowedIps') }}
        </FormHeading>
        <FormArrayField
          v-model="data.defaultAllowedIps"
          name="defaultAllowedIps"
        />
      </FormGroup>

      <FormGroup>
        <FormHeading :description="$t('admin.config.dnsDesc')">
          {{ $t('general.dns') }}
        </FormHeading>
        <FormArrayField v-model="data.defaultDns" name="defaultDns" />
      </FormGroup>

      <FormGroup>
        <FormHeading>{{ $t('form.sectionAdvanced') }}</FormHeading>
        <FormNumberField
          id="defaultMtu"
          v-model="data.defaultMtu"
          :label="$t('general.mtu')"
          :description="$t('admin.config.mtuDesc')"
        />
        <FormNumberField
          id="defaultPersistentKeepalive"
          v-model="data.defaultPersistentKeepalive"
          :label="$t('general.persistentKeepalive')"
          :description="$t('admin.config.persistentKeepaliveDesc')"
        />
      </FormGroup>

      <div class="hr-subcard flex flex-wrap items-center gap-2.5 p-4 sm:p-5">
        <BaseButton variant="primary" type="submit">
          {{ $t('form.save') }}
        </BaseButton>
        <BaseButton variant="ghost" type="button" @click="revert">
          {{ $t('form.revert') }}
        </BaseButton>
      </div>
    </FormElement>

    <AdminTlsSection />
  </main>
</template>

<script lang="ts" setup>
const { data, revert } = useEditable(
  await useFetch(`/api/admin/userconfig`, { method: 'get' })
);

const _submit = useSubmit(
  `/api/admin/userconfig`,
  {
    method: 'post',
  },
  { revert }
);

function submit() {
  return _submit(data.value);
}
</script>
