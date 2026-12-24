<script setup lang="ts">
import {
  BadgeCheck,
  CircleCheckBig,
  CircleDot,
  CirclePlus,
  CircleCheck,
  ClipboardCheck,
  Hand,
  Hourglass,
  LayoutList,
  type LucideIcon,
  RotateCcw,
  SearchCheck,
  ThumbsUp,
  Trash2,
  UserCheck,
  Wrench,
} from "@lucide/vue";
import { nextTick } from "vue";
import { useI18n } from "vue-i18n";
import AppButton from "../design/AppButton.vue";
import LoadingShape from "../design/LoadingShape.vue";
import SkeletonBlock from "../design/SkeletonBlock.vue";
import StatusPill from "../design/StatusPill.vue";
import { type NoticeShownAs, showToast } from "../design/toasts.ts";
import type { ButtonVariant, Tone } from "../design/tones.ts";
import { categoryColour } from "../shop-floor/categories.ts";
import CategoryMark from "../shop-floor/CategoryMark.vue";
import {
  HUDDLE_GROUPS,
  type HuddleGroup,
  type HuddleTicket,
  type TicketState,
} from "./current-huddle.ts";
import type { TicketAction } from "./ticket-actions.ts";
import HuddleRecap from "./HuddleRecap.vue";
import {
  type ActionNotice,
  type HuddleFilter,
  useHuddle,
} from "./use-huddle.ts";

defineProps<{ zone: string }>();

const GROUP_TITLES = {
  new: "huddle.groups.new",
  stalled: "huddle.groups.stalled",
  verification_due: "huddle.groups.verificationDue",
  deleted: "huddle.groups.deleted",
} as const satisfies Record<HuddleGroup, string>;

const GROUP_ICONS = {
  new: CirclePlus,
  stalled: Hourglass,
  verification_due: ClipboardCheck,
  deleted: Trash2,
} as const satisfies Record<HuddleGroup, LucideIcon>;

const FILTERS = [
  "all",
  ...HUDDLE_GROUPS,
] as const satisfies ReadonlyArray<HuddleFilter>;

const FILTER_TITLES = {
  all: "huddle.all",
  ...GROUP_TITLES,
} as const satisfies Record<HuddleFilter, string>;

const FILTER_ICONS = {
  all: LayoutList,
  ...GROUP_ICONS,
} as const satisfies Record<HuddleFilter, LucideIcon>;

const GROUP_EMPTY = {
  new: "huddle.empty.new",
  stalled: "huddle.empty.stalled",
  verification_due: "huddle.empty.verificationDue",
  deleted: "huddle.empty.deleted",
} as const satisfies Record<HuddleGroup, string>;

const GROUP_EMPTY_ICONS = {
  new: ThumbsUp,
  stalled: ThumbsUp,
  verification_due: BadgeCheck,
  deleted: ThumbsUp,
} as const satisfies Record<HuddleGroup, LucideIcon>;

const STATE_NAMES = {
  reported: "huddle.states.reported",
  taken_on: "huddle.states.takenOn",
  resolved: "huddle.states.resolved",
  closed: "huddle.states.closed",
} as const satisfies Record<TicketState, string>;

const STATE_ICONS = {
  reported: CircleDot,
  taken_on: UserCheck,
  resolved: SearchCheck,
  closed: CircleCheckBig,
} as const satisfies Record<TicketState, LucideIcon>;

const STATE_TONES = {
  reported: "neutral",
  taken_on: "information",
  resolved: "warning",
  closed: "success",
} as const satisfies Record<TicketState, Tone>;

const STATES_IN_SENTENCE = {
  reported: "huddle.statesInSentence.reported",
  taken_on: "huddle.statesInSentence.takenOn",
  resolved: "huddle.statesInSentence.resolved",
  closed: "huddle.statesInSentence.closed",
} as const satisfies Record<TicketState, string>;

const ACTION_NAMES = {
  "take on": "huddle.actions.takeOn",
  resolve: "huddle.actions.resolve",
  verified: "huddle.actions.verified",
  refuted: "huddle.actions.refuted",
} as const satisfies Record<TicketAction, string>;

const ACTION_ICONS = {
  "take on": Hand,
  resolve: Wrench,
  verified: BadgeCheck,
  refuted: RotateCcw,
} as const satisfies Record<TicketAction, LucideIcon>;

const ACTION_VARIANTS = {
  "take on": "primary",
  resolve: "primary",
  verified: "success",
  refuted: "secondary",
} as const satisfies Record<TicketAction, ButtonVariant>;

const NOTICES = {
  applied: "huddle.notices.applied",
  "changed by a colleague": "huddle.notices.changedByAColleague",
  "not allowed": "huddle.notices.notAllowed",
  deleted: "huddle.notices.deleted",
  failed: "huddle.notices.failed",
} as const satisfies Record<ActionNotice["outcome"], string>;

const SKELETON_TICKETS = 3;

const NOTICES_SHOWN_AS = {
  applied: "success",
  "changed by a colleague": "in place",
  "not allowed": "in place",
  deleted: "in place",
  failed: "in place",
} as const satisfies Record<ActionNotice["outcome"], NoticeShownAs>;

const { t, d } = useI18n();
const { phase, read, end, choose, ticketView, act } = useHuddle();

const groupId = (group: HuddleGroup) => `huddle-${group}`;

const filterBy = async (chosen: HuddleFilter) => {
  choose(chosen);
  if (chosen === "all") return;
  await nextTick();
  document.getElementById(groupId(chosen))?.focus();
};
const titleId = (ticketId: number) => `huddle-ticket-${ticketId}`;

const describeNotice = (notice: ActionNotice | undefined) => {
  if (notice === undefined) return "";
  return "state" in notice
    ? t(NOTICES[notice.outcome], {
        state: t(STATES_IN_SENTENCE[notice.state]),
      })
    : t(NOTICES[notice.outcome]);
};

const noticeInPlace = (ticket: HuddleTicket) => {
  const { notice } = ticketView(ticket);
  return notice && NOTICES_SHOWN_AS[notice.outcome] === "in place"
    ? notice
    : undefined;
};

const actAndTell = async (ticket: HuddleTicket, action: TicketAction) => {
  const notice = await act(ticket, action);
  if (notice === undefined) return;
  const shownAs = NOTICES_SHOWN_AS[notice.outcome];
  if (shownAs !== "in place") {
    showToast({ kind: shownAs, message: describeNotice(notice) });
  }
};
</script>

<template>
  <section class="huddle" aria-labelledby="huddle-title">
    <h2 id="huddle-title" class="huddle__title">{{ t("huddle.title") }}</h2>
    <p class="huddle__zone">{{ t("huddle.zone", { zone }) }}</p>
    <HuddleRecap
      v-if="phase.phase === 'ended'"
      :recap="phase.recap"
      @next="read"
    />
    <LoadingShape
      v-else-if="phase.phase === 'reading'"
      :sentence="t('huddle.reading')"
    >
      <div class="huddle__skeleton">
        <div class="huddle__summary">
          <SkeletonBlock
            v-for="group in HUDDLE_GROUPS"
            :key="group"
            class="huddle__skeleton-tile"
            data-shape="tile"
          />
        </div>
        <div class="huddle__tickets">
          <SkeletonBlock class="huddle__skeleton-group-title" />
          <SkeletonBlock
            v-for="skeleton in SKELETON_TICKETS"
            :key="skeleton"
            class="huddle__skeleton-ticket"
            data-shape="ticket"
          />
        </div>
      </div>
    </LoadingShape>
    <template v-else-if="phase.phase === 'failed'">
      <p class="huddle__failed">{{ t("huddle.readingFailed") }}</p>
      <AppButton @click="read">{{ t("huddle.retry") }}</AppButton>
    </template>
    <template v-else>
      <p class="huddle__last" aria-live="polite">
        {{
          phase.huddle.last_huddle
            ? t("huddle.lastHuddle", {
                when: d(phase.huddle.last_huddle.ended_at, "moment"),
                member: phase.huddle.last_huddle.ran_by.name,
              })
            : t("huddle.firstHuddle")
        }}
      </p>
      <div
        class="huddle__summary huddle__summary--sticky"
        role="group"
        :aria-label="t('huddle.toReview')"
      >
        <button
          v-for="tile in FILTERS"
          :key="tile"
          type="button"
          class="huddle__tile"
          :aria-pressed="phase.filter === tile"
          @click="filterBy(tile)"
        >
          <component
            :is="FILTER_ICONS[tile]"
            class="huddle__icon"
            aria-hidden="true"
          />
          <span class="huddle__label">{{ t(FILTER_TITLES[tile]) }}</span>
          <span v-if="tile !== 'all'" class="huddle__count">{{
            phase.huddle[tile].length
          }}</span>
        </button>
      </div>
      <div class="huddle__groups">
        <section
          v-for="group in phase.groupsShown"
          :id="groupId(group)"
          :key="group"
          class="huddle__group"
          :aria-labelledby="`${groupId(group)}-title`"
          tabindex="-1"
        >
          <h3 :id="`${groupId(group)}-title`" class="huddle__group-title">
            <component
              :is="GROUP_ICONS[group]"
              class="huddle__icon"
              aria-hidden="true"
            />
            {{ t(GROUP_TITLES[group]) }}
          </h3>
          <ul v-if="phase.huddle[group].length > 0" class="huddle__tickets">
            <li
              v-for="ticket in phase.huddle[group]"
              :key="ticket.id"
              class="huddle__ticket"
              :data-category="ticket.category"
              :style="categoryColour(ticket.category)"
            >
              <div class="huddle__ticket-summary">
                <CategoryMark
                  class="huddle__category"
                  :category="ticket.category"
                />
                <span :id="titleId(ticket.id)" class="huddle__ticket-title">{{
                  ticket.title
                }}</span>
                <StatusPill
                  v-if="'state' in ticket"
                  :icon="STATE_ICONS[ticket.state]"
                  :label="t(STATE_NAMES[ticket.state])"
                  :tone="STATE_TONES[ticket.state]"
                />
                <StatusPill
                  v-if="'state' in ticket && ticketView(ticket).treated"
                  :icon="CircleCheck"
                  :label="t('huddle.treated')"
                  tone="success"
                />
              </div>
              <template v-if="'state' in ticket">
                <div
                  v-if="ticketView(ticket).actions.length > 0"
                  class="huddle__actions"
                >
                  <AppButton
                    v-for="action in ticketView(ticket).actions"
                    :key="action"
                    :busy="ticketView(ticket).busy"
                    :aria-describedby="titleId(ticket.id)"
                    :variant="ACTION_VARIANTS[action]"
                    :icon="ACTION_ICONS[action]"
                    @click="actAndTell(ticket, action)"
                    >{{ t(ACTION_NAMES[action]) }}</AppButton
                  >
                </div>
                <p
                  v-if="noticeInPlace(ticket)"
                  role="status"
                  class="huddle__notice"
                  :data-outcome="noticeInPlace(ticket)?.outcome"
                >
                  {{ describeNotice(noticeInPlace(ticket)) }}
                </p>
              </template>
            </li>
          </ul>
          <p v-else class="huddle__empty">
            <component
              :is="GROUP_EMPTY_ICONS[group]"
              class="huddle__icon"
              aria-hidden="true"
            />
            <span>{{ t(GROUP_EMPTY[group]) }}</span>
          </p>
        </section>
      </div>
      <p class="huddle__others">
        {{
          t(
            "huddle.others",
            { count: phase.huddle.other_count },
            phase.huddle.other_count,
          )
        }}
      </p>
      <div class="huddle__end">
        <output class="huddle__progress">
          {{ t("huddle.progress", phase.progress) }}
        </output>
        <AppButton :busy="phase.ending === 'ending'" @click="end">{{
          t("huddle.end")
        }}</AppButton>
        <p v-if="phase.ending === 'ending'" aria-live="polite">
          {{ t("huddle.ending") }}
        </p>
        <p
          v-else-if="phase.ending === 'failed'"
          class="huddle__failed"
          role="alert"
        >
          {{ t("huddle.endingFailed") }}
        </p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.huddle {
  --huddle-summary-block-size: 8rem;
  --huddle-end-block-size: calc(var(--touch-target) + var(--space-6));

  display: grid;
  gap: var(--space-4);
}

.huddle__title,
.huddle__zone,
.huddle__last,
.huddle__failed,
.huddle__empty,
.huddle__others,
.huddle__end p {
  margin: 0;
}

.huddle__title {
  font-size: var(--font-size-title);
}

.huddle__zone,
.huddle__last,
.huddle__empty,
.huddle__others {
  color: var(--colour-muted-ink);
}

.huddle__end {
  position: sticky;
  inset-block-end: var(--bottom-bar-block-size, 0px);
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-3);
  min-block-size: var(--huddle-end-block-size);
  padding-block: var(--space-2);
  background: var(--colour-paper);
  box-shadow: 0 -1px 0 var(--colour-track);
}

.huddle__progress {
  font-weight: var(--font-weight-strong);
}

.huddle__end [role="alert"] {
  flex-basis: 100%;
}

.huddle__failed {
  color: var(--colour-failed);
}

.huddle__summary {
  display: grid;
  grid-auto-columns: minmax(8.5rem, 1fr);
  grid-auto-flow: column;
  gap: var(--space-2);
  overflow-x: auto;
  scroll-snap-type: inline proximity;
}

.huddle__summary--sticky {
  position: sticky;
  inset-block-start: 0;
  z-index: 1;
  padding-block: var(--space-2);
  background: var(--colour-paper);
  box-shadow: 0 1px 0 var(--colour-track);
}

.huddle__skeleton {
  display: grid;
  gap: var(--space-4);
}

.huddle__skeleton-tile {
  block-size: 4.5rem;
}

.huddle__skeleton-group-title {
  inline-size: 12rem;
  block-size: 1.5rem;
}

.huddle__skeleton-ticket {
  block-size: 5.5rem;
}

.huddle__tile {
  display: grid;
  grid-template-areas:
    "icon count"
    "label label";
  grid-template-columns: auto 1fr;
  align-items: center;
  align-content: start;
  gap: var(--space-1) var(--space-2);
  min-block-size: var(--touch-target);
  padding: var(--space-2) var(--space-3);
  font: inherit;
  font-weight: var(--font-weight-strong);
  line-height: 1.25;
  text-align: start;
  color: var(--colour-ink);
  background: var(--colour-surface);
  border: 2px solid transparent;
  border-radius: var(--radius);
  cursor: pointer;
  scroll-snap-align: start;
}

.huddle__tile[aria-pressed="true"] {
  color: var(--colour-action);
  background: var(--colour-paper);
  border-color: var(--colour-action);
}

.huddle__tile:focus-visible,
.huddle__group:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.huddle__icon {
  flex: none;
  inline-size: 1.25rem;
  block-size: 1.25rem;
}

.huddle__tile .huddle__icon {
  grid-area: icon;
}

.huddle__label {
  grid-area: label;
}

.huddle__count {
  grid-area: count;
  justify-self: end;
  line-height: 1;
  font-size: var(--font-size-title);
}

.huddle__groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr));
  gap: var(--space-6);
}

.huddle__group {
  display: grid;
  align-content: start;
  gap: var(--space-2);
  border-radius: var(--radius);
}

/* WCAG 2.4.11: what takes the focus is never hidden under the sticky tiles or the end bar. */
.huddle__group,
.huddle__group :deep(button) {
  scroll-margin-block: calc(var(--huddle-summary-block-size) + var(--space-2))
    calc(
      var(--huddle-end-block-size) + var(--bottom-bar-block-size, 0px) +
        var(--space-2)
    );
}

.huddle__group-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--font-size-body);
}

.huddle__tickets {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.huddle__ticket {
  display: grid;
  gap: var(--space-2);
  min-block-size: var(--touch-target);
  padding: var(--space-2) var(--space-3);
  background: var(--colour-surface);
  border-inline-start: 4px solid var(--category-colour);
  border-radius: var(--radius);
}

.huddle__ticket-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
}

.huddle__ticket-title {
  flex: 1 1 12rem;
}

.huddle__empty {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px dashed var(--colour-muted-ink);
  border-radius: var(--radius);
}

.huddle__empty .huddle__icon {
  color: var(--colour-success);
}

.huddle__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.huddle__notice {
  margin: 0;
}

.huddle__notice[data-outcome="changed by a colleague"],
.huddle__notice[data-outcome="not allowed"],
.huddle__notice[data-outcome="failed"] {
  color: var(--colour-failed);
  font-weight: var(--font-weight-strong);
}

.huddle__ticket[data-category="safety"] {
  border-inline-start-width: 8px;
}

.huddle__category {
  flex: none;
  font-size: 0.875rem;
}
</style>
