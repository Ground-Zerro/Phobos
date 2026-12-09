<template>
  <ToastRoot
    v-for="(e, i) in count"
    :key="i"
    :class="[
      'hr-toast grid grid-cols-[auto_1fr_auto] items-start gap-x-3 rounded-hr-m border border-line bg-surface-1 p-3.5 text-ink-1 shadow-popover data-[swipe=cancel]:translate-x-0 data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)]',
      {
        'border-l-4 border-l-success': e.type === 'success',
        'border-l-4 border-l-danger': e.type === 'error',
      },
    ]"
  >
    <span
      class="hr-status-dot mt-1.5"
      :class="e.type === 'success' ? 'hr-status-dot-ok' : 'hr-status-dot-bad'"
    />
    <div class="min-w-0">
      <ToastTitle
        v-if="e.title"
        class="text-[13px] font-semibold leading-snug text-ink-1"
      >
        {{ e.title }}
      </ToastTitle>
      <ToastDescription
        class="mt-0.5 break-words text-xs leading-relaxed text-ink-2"
      >
        {{ e.message }}
      </ToastDescription>
      <ToastAction as-child alt-text="toast">
        <slot />
      </ToastAction>
    </div>
    <ToastClose
      :aria-label="$t('general.close')"
      class="hr-icon-action -mr-1 -mt-1 h-7 w-7 min-w-7 text-ink-4 hover:text-ink-1"
    >
      <IconsClose class="size-3.5" aria-hidden />
    </ToastClose>
  </ToastRoot>
</template>

<script setup lang="ts">
import {
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastRoot,
  ToastTitle,
} from 'radix-vue';

defineExpose({
  publish,
});

const count = reactive<ToastParams[]>([]);

function publish(e: ToastParams) {
  count.push({ type: e.type, title: e.title, message: e.message });
}
</script>
