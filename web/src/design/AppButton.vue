<script setup lang="ts">
import { Primitive } from "reka-ui";
</script>

<template>
  <Primitive as="button" type="button" class="app-button">
    <slot />
  </Primitive>
</template>

<style scoped>
.app-button {
  min-block-size: var(--touch-target);
  min-inline-size: var(--touch-target);
  padding: var(--space-2) var(--space-6);
  font: inherit;
  font-weight: var(--font-weight-strong);
  color: var(--colour-on-action);
  background: var(--colour-action);
  border: none;
  border-radius: var(--radius);
  cursor: pointer;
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
