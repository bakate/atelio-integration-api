<script setup lang="ts">
import { Check, CircleX, CloudOff, type LucideIcon, Send } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import AppButton from "../design/AppButton.vue";
import LoadingShape from "../design/LoadingShape.vue";
import SkeletonBlock from "../design/SkeletonBlock.vue";
import StatusPill from "../design/StatusPill.vue";
import { type NoticeShownAs, showToast } from "../design/toasts.ts";
import type { Tone } from "../design/tones.ts";
import { CATEGORIES, categoryColour } from "../shop-floor/categories.ts";
import CategoryMark from "../shop-floor/CategoryMark.vue";
import {
  DESCRIPTION_MAXIMUM_LENGTH,
  type DraftProblem,
  TITLE_MAXIMUM_LENGTH,
} from "./report-draft.ts";
import type { Refusal } from "./reports.ts";
import type { DraftNotice, QueuedReport, SendOutcome } from "./send-queue.ts";
import { useReportForm } from "./use-report-form.ts";

const props = defineProps<{ memberId: number; memberNodeId: number }>();

const PROBLEM_MESSAGES = {
  "no category": "report.problems.noCategory",
  "no title": "report.problems.noTitle",
  "title too long": "report.problems.titleTooLong",
  "description too long": "report.problems.descriptionTooLong",
} as const satisfies Record<DraftProblem, string>;

const NOTICE_MESSAGES = {
  sending: "report.sending",
  recorded: "report.recorded",
  waiting: "report.waiting",
} as const satisfies Record<Exclude<DraftNotice["state"], "refused">, string>;

const NOTICES_SHOWN_AS = {
  sending: "in place",
  recorded: "success",
  waiting: "waiting",
  refused: "in place",
} as const satisfies Record<DraftNotice["state"], NoticeShownAs>;

const REFUSAL_MESSAGES = {
  "session ended": "report.refusals.sessionEnded",
  "unknown line": "report.refusals.unknownLine",
  "invalid report": "report.refusals.invalidReport",
} as const satisfies Record<Refusal, string>;

const QUEUED_STATES = {
  waiting: "report.queue.waiting",
  sending: "report.queue.sending",
  recorded: "report.queue.recorded",
  refused: "report.queue.refused",
} as const satisfies Record<QueuedReport["state"], string>;

const QUEUED_ICONS = {
  waiting: CloudOff,
  sending: Send,
  recorded: Check,
  refused: CircleX,
} as const satisfies Record<QueuedReport["state"], LucideIcon>;

const QUEUED_TONES = {
  waiting: "warning",
  sending: "information",
  recorded: "success",
  refused: "danger",
} as const satisfies Record<QueuedReport["state"], Tone>;

const LIMITS = {
  titleMaximum: TITLE_MAXIMUM_LENGTH,
  descriptionMaximum: DESCRIPTION_MAXIMUM_LENGTH,
};

const { t } = useI18n();

const tell = (outcome: SendOutcome) => {
  showToast({
    kind: NOTICES_SHOWN_AS[outcome.state],
    message: describeNotice(outcome),
  });
};

const {
  lines,
  nodeId,
  category,
  title,
  description,
  problems,
  notice,
  queue,
  list,
  send,
} = useReportForm(props, tell);

const describeNotice = (notice: DraftNotice) => {
  if (notice.state === "refused") return t(REFUSAL_MESSAGES[notice.refusal]);
  return t(NOTICE_MESSAGES[notice.state], { title: notice.report.title });
};

const noticeInPlace = computed(() =>
  notice.value && NOTICES_SHOWN_AS[notice.value.state] === "in place"
    ? notice.value
    : undefined,
);
</script>

<template>
  <section class="report" aria-labelledby="report-heading">
    <h2 id="report-heading" class="report__heading">
      {{ t("report.heading") }}
    </h2>
    <LoadingShape v-if="!lines" :sentence="t('report.listingLines')">
      <div class="report__form">
        <SkeletonBlock class="report__skeleton-label" />
        <SkeletonBlock class="report__skeleton-input" data-shape="line" />
        <div class="report__categories">
          <SkeletonBlock
            v-for="option in CATEGORIES"
            :key="option"
            class="report__skeleton-category"
          />
        </div>
        <SkeletonBlock class="report__skeleton-input" />
        <SkeletonBlock class="report__skeleton-description" />
        <SkeletonBlock class="report__skeleton-send" />
      </div>
    </LoadingShape>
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
          :style="categoryColour(option)"
        >
          <input v-model="category" type="radio" :value="option" />
          <CategoryMark class="report__category-mark" :category="option" />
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
        <template v-if="noticeInPlace">{{
          describeNotice(noticeInPlace)
        }}</template>
      </p>
    </form>
    <section
      v-if="queue.length > 0"
      class="report__queue"
      aria-labelledby="report-queue-heading"
    >
      <h3 id="report-queue-heading" class="report__queue-heading">
        {{ t("report.queue.heading") }}
      </h3>
      <ul class="report__queued">
        <li
          v-for="queued in queue"
          :key="queued.report.idempotencyKey"
          :data-state="queued.state"
        >
          <span class="report__queued-title">{{ queued.report.title }}</span>
          <StatusPill
            :icon="QUEUED_ICONS[queued.state]"
            :label="t(QUEUED_STATES[queued.state])"
            :tone="QUEUED_TONES[queued.state]"
          />
        </li>
      </ul>
    </section>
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
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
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
  border-inline-start: 6px solid var(--category-colour);
  border-radius: var(--radius);
  cursor: pointer;
}

.report__category[data-category="safety"] {
  border-inline-start-width: 10px;
}

.report__category:has(input:checked) {
  border-color: var(--colour-action);
}

.report__category:has(input:focus-visible) {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.report__category-mark {
  flex: 1;
  min-inline-size: 0;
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

.report__queue {
  display: grid;
  gap: var(--space-2);
}

.report__queue-heading {
  margin: 0;
  font-size: inherit;
}

.report__queued {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.report__queued > li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  background: var(--colour-surface);
  border-radius: var(--radius);
}

.report__queued-title {
  font-weight: var(--font-weight-strong);
  overflow-wrap: anywhere;
}

.report__skeleton-label {
  inline-size: 6rem;
}

.report__skeleton-input {
  block-size: var(--touch-target);
}

.report__skeleton-category {
  block-size: calc(var(--touch-target) * 1.5);
}

.report__skeleton-description {
  block-size: 7.5rem;
}

.report__skeleton-send {
  inline-size: 11rem;
  block-size: var(--touch-target);
}

.report :deep(.report__send) {
  justify-self: start;
}
</style>
