<script setup lang="ts">
import { CircleCheckBig } from "@lucide/vue";
import { onMounted, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import AppButton from "../design/AppButton.vue";
import { TICKET_ACTIONS, type TicketAction } from "./ticket-actions.ts";
import type { RecapCounts } from "./use-huddle.ts";

defineProps<{ recap: RecapCounts }>();
defineEmits<{ next: [] }>();

const RECAP_LABELS = {
  "take on": "huddle.recap.actions.takeOn",
  resolve: "huddle.recap.actions.resolve",
  verified: "huddle.recap.actions.verified",
  refuted: "huddle.recap.actions.refuted",
} as const satisfies Record<TicketAction, string>;

const { t } = useI18n();
const title = useTemplateRef("title");

// WCAG 2.4.3: the button that ended the huddle is gone, so the focus must not fall back to the page.
onMounted(() => title.value?.focus());
</script>

<template>
  <section class="huddle-recap" aria-labelledby="huddle-recap-title">
    <h3
      id="huddle-recap-title"
      ref="title"
      class="huddle-recap__title"
      tabindex="-1"
    >
      <CircleCheckBig class="huddle-recap__icon" aria-hidden="true" />
      {{ t("huddle.recap.title") }}
    </h3>
    <p class="huddle-recap__lead">{{ t("huddle.recap.lead") }}</p>
    <ul class="huddle-recap__items">
      <li
        v-for="action in TICKET_ACTIONS"
        :key="action"
        class="huddle-recap__item"
      >
        <strong class="huddle-recap__count">{{ recap[action] }}</strong>
        {{ t(RECAP_LABELS[action]) }}
      </li>
    </ul>
    <AppButton variant="primary" @click="$emit('next')">{{
      t("huddle.recap.next")
    }}</AppButton>
  </section>
</template>

<style scoped>
.huddle-recap {
  display: grid;
  gap: var(--space-4);
}

.huddle-recap__title,
.huddle-recap__lead {
  margin: 0;
}

.huddle-recap__title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-title);
  border-radius: var(--radius);
}

.huddle-recap__title:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.huddle-recap__icon {
  flex: none;
  inline-size: 1.5rem;
  block-size: 1.5rem;
  color: var(--colour-success);
}

.huddle-recap__lead {
  color: var(--colour-muted-ink);
}

.huddle-recap__items {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.huddle-recap__item {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-3) var(--space-4);
  font-weight: var(--font-weight-strong);
  background: var(--colour-surface);
  border-radius: var(--radius);
}

.huddle-recap__count {
  display: block;
  line-height: 1;
  font-size: var(--font-size-title);
}
</style>
