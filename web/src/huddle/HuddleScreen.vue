<script setup lang="ts">
import {
  CirclePlus,
  ClipboardCheck,
  Hourglass,
  type LucideIcon,
  Trash2,
} from "@lucide/vue";
import { useI18n } from "vue-i18n";
import AppButton from "../design/AppButton.vue";
import {
  type Category,
  HUDDLE_GROUPS,
  type HuddleGroup,
} from "./current-huddle.ts";
import { useHuddle } from "./use-huddle.ts";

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

const GROUP_EMPTY = {
  new: "huddle.empty.new",
  stalled: "huddle.empty.stalled",
  verification_due: "huddle.empty.verificationDue",
  deleted: "huddle.empty.deleted",
} as const satisfies Record<HuddleGroup, string>;

const CATEGORY_NAMES = {
  safety: "huddle.categories.safety",
  quality: "huddle.categories.quality",
  cost: "huddle.categories.cost",
  delivery: "huddle.categories.delivery",
  people: "huddle.categories.people",
} as const satisfies Record<Category, string>;

const { t, d } = useI18n();
const { reading, read, ending, end } = useHuddle();

const groupId = (group: HuddleGroup) => `huddle-${group}`;
</script>

<template>
  <section class="huddle" aria-labelledby="huddle-title">
    <h2 id="huddle-title" class="huddle__title">{{ t("huddle.title") }}</h2>
    <p class="huddle__zone">{{ t("huddle.zone", { zone }) }}</p>
    <p v-if="!reading" aria-live="polite">{{ t("huddle.reading") }}</p>
    <template v-else-if="reading.outcome === 'failed'">
      <p class="huddle__failed">{{ t("huddle.readingFailed") }}</p>
      <AppButton @click="read">{{ t("huddle.retry") }}</AppButton>
    </template>
    <template v-else>
      <p class="huddle__last" aria-live="polite">
        {{
          reading.huddle.last_huddle
            ? t("huddle.lastHuddle", {
                when: d(reading.huddle.last_huddle.ended_at, "moment"),
                member: reading.huddle.last_huddle.ran_by.name,
              })
            : t("huddle.firstHuddle")
        }}
      </p>
      <nav :aria-label="t('huddle.toReview')">
        <ul class="huddle__summary">
          <li v-for="group in HUDDLE_GROUPS" :key="group">
            <a class="huddle__jump" :href="`#${groupId(group)}`">
              <component
                :is="GROUP_ICONS[group]"
                class="huddle__icon"
                aria-hidden="true"
              />
              <span class="huddle__label">{{ t(GROUP_TITLES[group]) }}</span>
              <span class="huddle__count">{{
                reading.huddle[group].length
              }}</span>
            </a>
          </li>
        </ul>
      </nav>
      <div class="huddle__groups">
        <section
          v-for="group in HUDDLE_GROUPS"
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
          <ul v-if="reading.huddle[group].length > 0" class="huddle__tickets">
            <li
              v-for="ticket in reading.huddle[group]"
              :key="ticket.id"
              class="huddle__ticket"
            >
              <span class="huddle__category" :data-category="ticket.category">{{
                t(CATEGORY_NAMES[ticket.category])
              }}</span>
              <span>{{ ticket.title }}</span>
            </li>
          </ul>
          <p v-else class="huddle__empty">{{ t(GROUP_EMPTY[group]) }}</p>
        </section>
      </div>
      <p class="huddle__others">
        {{
          t(
            "huddle.others",
            { count: reading.huddle.other_count },
            reading.huddle.other_count,
          )
        }}
      </p>
      <div class="huddle__end">
        <AppButton
          :aria-disabled="ending === 'ending'"
          @click="end(reading.huddle.cursor)"
          >{{ t("huddle.end") }}</AppButton
        >
        <p v-if="ending === 'ending'" aria-live="polite">
          {{ t("huddle.ending") }}
        </p>
        <p v-else-if="ending === 'failed'" class="huddle__failed" role="alert">
          {{ t("huddle.endingFailed") }}
        </p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.huddle {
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
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}

.huddle__failed {
  color: var(--colour-failed);
}

.huddle__summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  grid-auto-rows: 1fr;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.huddle__summary > li {
  display: flex;
}

.huddle__jump {
  display: grid;
  flex: 1;
  grid-template-areas:
    "icon count"
    "label label";
  grid-template-columns: auto 1fr;
  align-items: center;
  align-content: start;
  gap: var(--space-1) var(--space-2);
  min-block-size: var(--touch-target);
  padding: var(--space-3) var(--space-4);
  color: var(--colour-ink);
  font-weight: var(--font-weight-strong);
  text-decoration: none;
  background: var(--colour-surface);
  border-radius: var(--radius);
}

.huddle__jump:focus-visible,
.huddle__group:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.huddle__icon {
  flex: none;
  inline-size: 1.25rem;
  block-size: 1.25rem;
}

.huddle__jump .huddle__icon {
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
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-block-size: var(--touch-target);
  padding: var(--space-2) var(--space-3);
  background: var(--colour-surface);
  border-radius: var(--radius);
}

.huddle__category {
  flex: none;
  min-inline-size: 5.5rem;
  padding: var(--space-1) var(--space-2);
  font-size: 0.875rem;
  font-weight: var(--font-weight-strong);
  text-align: center;
  color: var(--colour-on-action);
  background: var(--colour-muted-ink);
  border-radius: var(--radius);
}

.huddle__category[data-category="safety"] {
  background: var(--colour-failed);
}
</style>
