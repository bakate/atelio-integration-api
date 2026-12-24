<template>
  <span class="skeleton-block" />
</template>

<style scoped>
.skeleton-block {
  display: block;
  min-block-size: 1rem;
  background: linear-gradient(
      90deg,
      transparent 0%,
      var(--colour-skeleton-sweep) 50%,
      transparent 100%
    )
    var(--colour-skeleton) no-repeat;
  background-size: 50% 100%;
  border-radius: var(--radius);
  animation: skeleton-block-sweep 1.5s ease-in-out infinite;
}

@keyframes skeleton-block-sweep {
  from {
    background-position: -100% 0;
  }
  to {
    background-position: 200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-block {
    animation: none;
    background-image: none;
  }
}
</style>
