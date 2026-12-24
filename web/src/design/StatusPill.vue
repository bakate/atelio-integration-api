<script setup lang="ts">
import type { LucideIcon } from "@lucide/vue";
import type { Tone } from "./tones.ts";

defineProps<{ icon: LucideIcon; label: string; tone: Tone }>();
</script>

<template>
  <span class="status-pill" :data-tone="tone">
    <component :is="icon" class="status-pill__icon" aria-hidden="true" />
    <span>{{ label }}</span>
  </span>
</template>

<style scoped>
.status-pill {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  font-size: 0.875rem;
  font-weight: var(--font-weight-strong);
  line-height: 1.25;
  color: var(--tone-on);
  background: var(--tone-background);
  border: 1px solid var(--tone-edge);
  border-radius: 999px;
}

.status-pill__icon {
  flex: none;
  inline-size: 1rem;
  block-size: 1rem;
}
</style>
