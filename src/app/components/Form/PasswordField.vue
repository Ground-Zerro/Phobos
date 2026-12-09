<template>
  <FormFieldHeader :id="id" :label="label" :description="description" />
  <div class="relative flex items-center">
    <BaseInput
      :id="id"
      v-model.trim="data"
      :name="id"
      :type="visible ? 'text' : 'password'"
      :autocomplete="autocomplete"
      :placeholder="placeholder"
      class="pr-10"
    />
    <button
      type="button"
      class="hr-icon-action absolute right-1.5 h-7 w-7 min-w-7"
      :aria-label="
        visible ? $t('general.hidePassword') : $t('general.showPassword')
      "
      :title="visible ? $t('general.hidePassword') : $t('general.showPassword')"
      :aria-pressed="visible"
      @click="visible = !visible"
    >
      <IconsEyeSlash v-if="visible" class="size-4" />
      <IconsEye v-else class="size-4" />
    </button>
  </div>
</template>

<script lang="ts" setup>
defineProps<{
  id: string;
  label: string;
  autocomplete: string;
  description?: string;
  placeholder?: string;
}>();

const data = defineModel<string>();
const visible = ref(false);
</script>
