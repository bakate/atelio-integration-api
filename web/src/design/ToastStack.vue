<script setup lang="ts">
import { ToastProvider, ToastViewport } from "reka-ui";
import { useI18n } from "vue-i18n";
import ToastList from "./ToastList.vue";
import { TOAST_HOTKEY, TOAST_MILLISECONDS, toastManager } from "./toasts.ts";

const { t } = useI18n();
</script>

<template>
  <ToastProvider
    :toast-manager="toastManager"
    :label="t('toasts.label')"
    :duration="TOAST_MILLISECONDS"
    swipe-direction="down"
  >
    <ToastList />
    <ToastViewport
      class="toast-stack"
      :hotkey="[TOAST_HOTKEY]"
      :label="(hotkey: string) => t('toasts.viewport', { hotkey })"
    />
  </ToastProvider>
</template>

<style>
/* Not scoped: reka-ui gives the class to the viewport's inner list, not to its root, which holds the scope. */
.toast-stack {
  position: fixed;
  inset-inline: 0;
  inset-block-end: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-inline-size: 32rem;
  margin: 0 auto;
  padding: var(--space-4);
  list-style: none;
  outline: none;
  pointer-events: none;
}

/* Above the tab bar of a member who has one, which is fixed to the same edge. */
body:has(.member-screens__bar) .toast-stack {
  inset-block-end: calc(
    var(--touch-target-primary) + var(--space-4) + env(safe-area-inset-bottom)
  );
}

.toast-stack:empty {
  padding: 0;
}
</style>
