<script setup lang="ts">
defineProps<{ sentence: string }>();
</script>

<template>
  <div class="loading-shape">
    <p aria-live="polite" class="loading-shape__sentence" data-loading-sentence>
      {{ sentence }}
    </p>
    <div class="loading-shape__skeletons" aria-hidden="true">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.loading-shape {
  position: relative;
}

.loading-shape__sentence {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
