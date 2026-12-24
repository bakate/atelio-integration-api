<script setup lang="ts">
import type { LucideIcon } from "@lucide/vue";
import { Primitive } from "reka-ui";
import type { ButtonVariant, Tone } from "./tones.ts";

const { variant = "primary", icon = undefined } = defineProps<{
  variant?: ButtonVariant;
  icon?: LucideIcon;
}>();

const VARIANT_TONES = {
  primary: "information",
  secondary: "neutral",
  success: "success",
  danger: "danger",
} as const satisfies Record<ButtonVariant, Tone>;
</script>

<template>
  <Primitive
    as="button"
    type="button"
    class="app-button"
    :data-tone="VARIANT_TONES[variant]"
  >
    <component
      :is="icon"
      v-if="icon"
      class="app-button__icon"
      aria-hidden="true"
    />
    <slot />
  </Primitive>
</template>

<style scoped>
.app-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-block-size: var(--touch-target);
  min-inline-size: var(--touch-target);
  padding: var(--space-2) var(--space-6);
  font: inherit;
  font-weight: var(--font-weight-strong);
  color: var(--tone-on);
  background: var(--tone-background);
  border: 2px solid var(--tone-edge);
  border-radius: var(--radius);
  cursor: pointer;
}

.app-button__icon {
  flex: none;
  inline-size: 1.25rem;
  block-size: 1.25rem;
}

.app-button[aria-disabled="true"] {
  cursor: progress;
  opacity: 0.6;
}

.app-button:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 2px;
}
</style>
