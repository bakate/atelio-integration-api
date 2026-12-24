<script setup lang="ts">
import {
  Check,
  CircleCheckBig,
  CircleX,
  CloudOff,
  type LucideIcon,
  Send,
} from "@lucide/vue";
import { computed, useTemplateRef } from "vue";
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
  type FieldWithProblem,
  lengthSent,
  PROBLEM_FIELDS,
  TITLE_COUNT_SHOWN_FROM,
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

const PROBLEM_IDS = {
  category: "report-category-problem",
  title: "report-title-problem",
  description: "report-description-problem",
} as const satisfies Record<FieldWithProblem, string>;

const TITLE_COUNT_ID = "report-title-count";

const RECORDED_VIBRATION_MILLISECONDS = 60;

const LIMITS = {
  titleMaximum: TITLE_MAXIMUM_LENGTH,
  descriptionMaximum: DESCRIPTION_MAXIMUM_LENGTH,
};

const { t } = useI18n();

// The Vibration API is missing from Safari and from desktops: there, a report is recorded in silence.
const vibrate = () => {
  if ("vibrate" in navigator)
    navigator.vibrate(RECORDED_VIBRATION_MILLISECONDS);
};

const tell = (outcome: SendOutcome) => {
  if (outcome.state === "recorded") vibrate();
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

const titleInput = useTemplateRef("title-input");

const FIELDS = [HTMLInputElement, HTMLSelectElement, HTMLTextAreaElement];

const isInAField = (element: Element | null) =>
  FIELDS.some((field) => element instanceof field);

// An answer can come late, once the operator has moved on to another field: the focus stays there.
const sendThenReadyTheNext = async () => {
  const sent = await send();
  if (sent === "left the form" && !isInAField(document.activeElement)) {
    titleInput.value?.focus();
  }
};

const problemByField = computed(
  () =>
    new Map(
      problems.value.map((problem) => [PROBLEM_FIELDS[problem], problem]),
    ),
);

const problemMessage = (field: FieldWithProblem) => {
  const problem = problemByField.value.get(field);
  return problem ? t(PROBLEM_MESSAGES[problem], LIMITS) : undefined;
};

const titleLength = computed(() => lengthSent(title.value));

const titleCountShown = computed(
  () => titleLength.value >= TITLE_COUNT_SHOWN_FROM,
);

const describedBy = (...ids: ReadonlyArray<string | false>) =>
  ids.filter((id) => id !== false).join(" ") || undefined;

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
    <form
      v-else
      class="report__form"
      novalidate
      @submit.prevent="sendThenReadyTheNext"
    >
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
      <fieldset
        class="report__categories"
        :aria-describedby="
          describedBy(problemByField.has('category') && PROBLEM_IDS.category)
        "
      >
        <legend>{{ t("report.category") }}</legend>
        <label
          v-for="option in CATEGORIES"
          :key="option"
          class="report__category"
          :data-category="option"
          :style="categoryColour(option)"
        >
          <input
            v-model="category"
            class="report__category-input"
            type="radio"
            :value="option"
          />
          <CategoryMark class="report__category-mark" :category="option" />
          <CircleCheckBig
            v-if="category === option"
            class="report__category-chosen"
            data-chosen-mark
            aria-hidden="true"
          />
        </label>
        <p
          v-if="problemByField.has('category')"
          :id="PROBLEM_IDS.category"
          class="report__problem"
          role="alert"
        >
          {{ problemMessage("category") }}
        </p>
      </fieldset>
      <div class="report__field">
        <label for="report-title">{{ t("report.titleLabel") }}</label>
        <input
          id="report-title"
          ref="title-input"
          v-model="title"
          class="report__input"
          type="text"
          autocomplete="off"
          :aria-invalid="problemByField.has('title') || undefined"
          :aria-describedby="
            describedBy(
              titleCountShown && TITLE_COUNT_ID,
              problemByField.has('title') && PROBLEM_IDS.title,
            )
          "
        />
        <p
          v-if="titleCountShown"
          :id="TITLE_COUNT_ID"
          class="report__count"
          :data-over="titleLength > TITLE_MAXIMUM_LENGTH || undefined"
        >
          {{
            t("report.titleCount", {
              count: titleLength,
              maximum: TITLE_MAXIMUM_LENGTH,
            })
          }}
        </p>
        <p
          v-if="problemByField.has('title')"
          :id="PROBLEM_IDS.title"
          class="report__problem"
          role="alert"
        >
          {{ problemMessage("title") }}
        </p>
      </div>
      <div class="report__field">
        <label for="report-description">{{ t("report.description") }}</label>
        <textarea
          id="report-description"
          v-model="description"
          class="report__input"
          rows="4"
          :aria-invalid="problemByField.has('description') || undefined"
          :aria-describedby="
            describedBy(
              problemByField.has('description') && PROBLEM_IDS.description,
            )
          "
        />
        <p
          v-if="problemByField.has('description')"
          :id="PROBLEM_IDS.description"
          class="report__problem"
          role="alert"
        >
          {{ problemMessage("description") }}
        </p>
      </div>
      <AppButton
        type="submit"
        class="report__send"
        data-pinned="action"
        :icon="Send"
      >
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
.report__problem,
.report__count[data-over] {
  color: var(--colour-failed);
}

.report__problem,
.report__count {
  margin: 0;
}

.report__count {
  font-weight: normal;
  color: var(--colour-muted-ink);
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

.report__categories > .report__problem {
  grid-column: 1 / -1;
  font-weight: var(--font-weight-strong);
}

/* Large enough for a gloved finger: the whole tile is the radio button's label. */
.report__category {
  position: relative;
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
  background: var(--colour-paper);
  border-block: 4px solid var(--colour-action);
  border-inline-end: 4px solid var(--colour-action);
}

.report__category:has(input:focus-visible) {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.report__category-mark {
  flex: 1;
  min-inline-size: 0;
}

/* Never display: none, which would take the radio button from the keyboard and assistive technology. */
.report__category-input {
  position: absolute;
  inset: 0;
  margin: 0;
  appearance: none;
  cursor: pointer;
}

.report__category-chosen {
  position: absolute;
  inset-block-start: var(--space-1);
  inset-inline-end: var(--space-1);
  inline-size: 1.25rem;
  block-size: 1.25rem;
  color: var(--colour-action);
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
  block-size: var(--touch-target-primary);
}

.report :deep(.report__send) {
  position: sticky;
  inset-block-end: calc(
    var(--bottom-bar-block-size, env(safe-area-inset-bottom)) + var(--space-2)
  );
  min-block-size: var(--touch-target-primary);
  box-shadow: var(--elevation-raised);
}
</style>
