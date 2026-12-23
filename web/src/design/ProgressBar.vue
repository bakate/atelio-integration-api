<script setup lang="ts">
import { ProgressIndicator, ProgressRoot } from "reka-ui";
import { computed } from "vue";

const props = defineProps<{
  value: number | null;
  max: number;
  label: string;
  valueText: string;
}>();

const filled = computed(() =>
  props.value === null ? undefined : props.value / props.max,
);
</script>

<template>
  <ProgressRoot
    :model-value="value"
    :max="max"
    :get-value-label="() => label"
    :get-value-text="() => valueText"
    class="progress-bar"
  >
    <ProgressIndicator
      class="progress-bar__indicator"
      :style="
        filled === undefined ? undefined : { transform: `scaleX(${filled})` }
      "
    />
  </ProgressRoot>
</template>

<style scoped>
.progress-bar {
  overflow: hidden;
  block-size: var(--space-2);
  background: var(--colour-track);
  border-radius: var(--radius);
}

.progress-bar__indicator {
  block-size: 100%;
  background: var(--colour-action);
  transform-origin: left;
  transition: transform 1s linear;
}

.progress-bar__indicator[data-state="indeterminate"] {
  inline-size: 30%;
  animation: progress-bar-sweep 1.5s ease-in-out infinite;
}

@keyframes progress-bar-sweep {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(340%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .progress-bar__indicator {
    transition: none;
  }

  .progress-bar__indicator[data-state="indeterminate"] {
    animation: none;
    inline-size: 100%;
    opacity: 0.4;
  }
}
</style>
