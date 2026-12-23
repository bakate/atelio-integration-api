<script setup lang="ts">
import { useI18n } from "vue-i18n";
import AppButton from "../design/AppButton.vue";
import { CATEGORIES, CATEGORY_NAMES } from "../shop-floor/categories.ts";
import {
  DESCRIPTION_MAXIMUM_LENGTH,
  type DraftProblem,
  TITLE_MAXIMUM_LENGTH,
} from "./report-draft.ts";
import type { Refusal } from "./reports.ts";
import { type SendingState, useReportForm } from "./use-report-form.ts";

const props = defineProps<{ memberNodeId: number }>();

const PROBLEM_MESSAGES = {
  "no category": "report.problems.noCategory",
  "no title": "report.problems.noTitle",
  "title too long": "report.problems.titleTooLong",
  "description too long": "report.problems.descriptionTooLong",
} as const satisfies Record<DraftProblem, string>;

const SENDING_MESSAGES = {
  sending: "report.sending",
  recorded: "report.recorded",
  failed: "report.failed",
} as const satisfies Record<Exclude<SendingState["state"], "refused">, string>;

const REFUSAL_MESSAGES = {
  "session ended": "report.refusals.sessionEnded",
  "unknown line": "report.refusals.unknownLine",
  "invalid report": "report.refusals.invalidReport",
} as const satisfies Record<Refusal, string>;

const LIMITS = {
  titleMaximum: TITLE_MAXIMUM_LENGTH,
  descriptionMaximum: DESCRIPTION_MAXIMUM_LENGTH,
};

const { t } = useI18n();
const {
  lines,
  nodeId,
  category,
  title,
  description,
  problems,
  sending,
  list,
  send,
} = useReportForm(props.memberNodeId);

const describeSending = (sending: SendingState) => {
  if (sending.state === "refused") return t(REFUSAL_MESSAGES[sending.refusal]);
  return t(
    SENDING_MESSAGES[sending.state],
    sending.state === "recorded" ? { title: sending.title } : {},
  );
};
</script>

<template>
  <section class="report" aria-labelledby="report-heading">
    <h2 id="report-heading" class="report__heading">
      {{ t("report.heading") }}
    </h2>
    <p v-if="!lines" aria-live="polite">{{ t("report.listingLines") }}</p>
    <template v-else-if="lines.outcome === 'failed'">
      <p class="report__failed">{{ t("report.listingLinesFailed") }}</p>
      <AppButton @click="list">{{ t("report.retry") }}</AppButton>
    </template>
    <form v-else class="report__form" novalidate @submit.prevent="send">
      <div class="report__field">
        <label for="report-line">{{ t("report.line") }}</label>
        <select id="report-line" v-model="nodeId" class="report__input">
          <option
            v-for="line in lines.lines"
            :key="line.node_id"
            :value="line.node_id"
          >
            {{ line.name }}
          </option>
        </select>
      </div>
      <fieldset class="report__categories">
        <legend>{{ t("report.category") }}</legend>
        <label
          v-for="option in CATEGORIES"
          :key="option"
          class="report__category"
          :data-category="option"
        >
          <input v-model="category" type="radio" :value="option" />
          {{ t(CATEGORY_NAMES[option]) }}
        </label>
      </fieldset>
      <div class="report__field">
        <label for="report-title">{{ t("report.titleLabel") }}</label>
        <input
          id="report-title"
          v-model="title"
          class="report__input"
          type="text"
          autocomplete="off"
        />
      </div>
      <div class="report__field">
        <label for="report-description">{{ t("report.description") }}</label>
        <textarea
          id="report-description"
          v-model="description"
          class="report__input"
          rows="4"
        />
      </div>
      <div v-if="problems.length > 0" role="alert">
        <ul class="report__problems">
          <li v-for="problem in problems" :key="problem">
            {{ t(PROBLEM_MESSAGES[problem], LIMITS) }}
          </li>
        </ul>
      </div>
      <AppButton type="submit" class="report__send">
        {{ t("report.send") }}
      </AppButton>
      <p class="report__sending" aria-live="polite">
        <template v-if="sending">{{ describeSending(sending) }}</template>
      </p>
    </form>
  </section>
</template>

<style scoped>
.report,
.report__form {
  display: grid;
  gap: var(--space-4);
}

.report__heading {
  margin: 0;
  font-size: var(--font-size-title);
}

.report__failed,
.report__sending {
  margin: 0;
}

.report__failed,
.report__problems {
  color: var(--colour-failed);
}

.report__field {
  display: grid;
  gap: var(--space-1);
  font-weight: var(--font-weight-strong);
}

.report__input {
  min-block-size: var(--touch-target);
  padding: var(--space-2) var(--space-3);
  font: inherit;
  color: var(--colour-ink);
  background: var(--colour-paper);
  border: 2px solid var(--colour-muted-ink);
  border-radius: var(--radius);
}

.report__input:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.report__categories {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: none;
}

.report__categories > legend {
  margin-block-end: var(--space-1);
  padding: 0;
  font-weight: var(--font-weight-strong);
}

/* Large enough for a gloved finger: the whole tile is the radio button's label. */
.report__category {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-block-size: calc(var(--touch-target) * 1.5);
  padding: var(--space-2) var(--space-3);
  font-weight: var(--font-weight-strong);
  background: var(--colour-surface);
  border: 2px solid transparent;
  border-radius: var(--radius);
  cursor: pointer;
}

.report__category:has(input:checked) {
  border-color: var(--colour-action);
}

.report__category:has(input:focus-visible) {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.report__category > input {
  flex: none;
  inline-size: 1.25rem;
  block-size: 1.25rem;
  margin: 0;
}

.report__problems {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding-inline-start: var(--space-6);
}

.report :deep(.report__send) {
  justify-self: start;
}
</style>
