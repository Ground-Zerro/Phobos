<template>
  <main v-if="data">
    <FormElement @submit.prevent="submit">
      <FormGroup>
        <FormHeading>{{ $t('pages.admin.hooks') }}</FormHeading>
        <FormTextArea
          id="PreUp"
          v-model="data.preUp"
          :label="$t('hooks.preUp')"
        />
        <FormTextArea
          id="PostUp"
          v-model="data.postUp"
          :label="$t('hooks.postUp')"
        />
        <FormTextArea
          id="PreDown"
          v-model="data.preDown"
          :label="$t('hooks.preDown')"
        />
        <FormTextArea
          id="PostDown"
          v-model="data.postDown"
          :label="$t('hooks.postDown')"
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
  </main>
</template>

<script setup lang="ts">
const { data, revert } = useEditable(
  await useFetch(`/api/admin/hooks`, { method: 'get' })
);

const _submit = useSubmit(
  `/api/admin/hooks`,
  {
    method: 'post',
  },
  { revert }
);

async function submit() {
  return _submit(data.value);
}
</script>
