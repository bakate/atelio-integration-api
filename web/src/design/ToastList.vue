<script setup lang="ts">
import { CircleCheckBig, CloudOff, type LucideIcon, X } from "@lucide/vue";
import {
  ToastClose,
  ToastDescription,
  ToastRoot,
  useToastManager,
} from "reka-ui";
import { useI18n } from "vue-i18n";
import type { ToastData, ToastKind } from "./toasts.ts";
import type { Tone } from "./tones.ts";

const KIND_ICONS = {
  success: CircleCheckBig,
  waiting: CloudOff,
} as const satisfies Record<ToastKind, LucideIcon>;

const KIND_TONES = {
  success: "success",
  waiting: "warning",
} as const satisfies Record<ToastKind, Tone>;

const { t } = useI18n();
const { toasts } = useToastManager<ToastData>();
</script>

<template>
  <ToastRoot
    v-for="toast in toasts"
    :key="toast.id"
    :toast="toast"
    class="toast"
    :data-tone="toast.data && KIND_TONES[toast.data.kind]"
  >
    <component
      :is="KIND_ICONS[toast.data.kind]"
      v-if="toast.data"
      class="toast__icon"
      aria-hidden="true"
    />
    <ToastDescription class="toast__message" />
    <ToastClose class="toast__dismiss" :aria-label="t('toasts.dismiss')">
      <X class="toast__icon" aria-hidden="true" />
    </ToastClose>
  </ToastRoot>
</template>

<style>
/* Not scoped: reka-ui teleports each toast from a fragment, which carries no scope. */
.toast {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  font-weight: var(--font-weight-strong);
  color: var(--tone-on);
  background: var(--tone-background);
  border-radius: var(--radius);
  box-shadow: var(--elevation-raised);
  pointer-events: auto;
}

.toast:focus-visible,
.toast__dismiss:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.toast[data-state="open"] {
  animation: toast-in 200ms ease-out;
}

.toast[data-state="closed"] {
  animation: toast-out 150ms ease-in forwards;
}

@media (prefers-reduced-motion: reduce) {
  .toast[data-state] {
    animation: none;
  }
}

/* Movement only, never opacity: a fading toast would fail AA contrast while it moves. */
@keyframes toast-in {
  from {
    transform: translateY(calc(100% + var(--space-4)));
  }
}

@keyframes toast-out {
  to {
    transform: translateY(calc(100% + var(--space-4)));
  }
}

.toast__message {
  flex: 1;
  margin: 0;
}

.toast__icon {
  flex: none;
  inline-size: 1.25rem;
  block-size: 1.25rem;
}

.toast__dismiss {
  display: inline-grid;
  flex: none;
  place-items: center;
  min-inline-size: var(--touch-target);
  min-block-size: var(--touch-target);
  padding: 0;
  color: inherit;
  background: none;
  border: none;
  border-radius: var(--radius);
  cursor: pointer;
}
</style>
