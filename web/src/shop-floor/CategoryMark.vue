<script setup lang="ts">
import { useI18n } from "vue-i18n";
import {
  type Category,
  CATEGORY_ICONS,
  CATEGORY_LETTERS,
  CATEGORY_NAMES,
  categoryColour,
} from "./categories.ts";

defineProps<{ category: Category }>();

const { t } = useI18n();
</script>

<template>
  <span
    class="category"
    :data-category="category"
    :style="categoryColour(category)"
  >
    <span class="category__mark" aria-hidden="true">
      <component :is="CATEGORY_ICONS[category]" class="category__icon" />
      <span>{{ t(CATEGORY_LETTERS[category]) }}</span>
    </span>
    <span class="category__name">{{ t(CATEGORY_NAMES[category]) }}</span>
  </span>
</template>

<style scoped>
.category {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  font-weight: var(--font-weight-strong);
}

.category__mark {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  line-height: 1;
  color: var(--colour-on-category);
  background: var(--category-colour);
  border-radius: var(--radius);
}

.category__icon {
  inline-size: 1.125rem;
  block-size: 1.125rem;
}

.category[data-category="safety"] .category__mark {
  padding: var(--space-2) var(--space-3);
  outline: 2px solid var(--category-colour);
  outline-offset: 2px;
}

.category[data-category="safety"] .category__name {
  color: var(--category-colour);
}
</style>
