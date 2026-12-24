<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from "reka-ui";
import { computed, h, type VNode } from "vue";
import { useI18n } from "vue-i18n";
import type { Member } from "../entry-point/v2.ts";
import HuddleScreen from "../huddle/HuddleScreen.vue";
import ReportForm from "../report/ReportForm.vue";
import {
  SCREEN_ICONS,
  SCREEN_NAMES,
  type Screen,
  screensOf,
  tabsOf,
} from "./screens.ts";

const { member } = defineProps<{ member: Member }>();

const { t } = useI18n();

const SCREEN_VIEWS = {
  huddle: ({ branch }) => h(HuddleScreen, { zone: branch.name }),
  report: ({ id, branch }) =>
    h(ReportForm, { memberId: id, memberNodeId: branch.node_id }),
} as const satisfies Record<Screen, (member: Member) => VNode>;

const ScreenView = ({ screen }: Readonly<{ screen: Screen }>) =>
  SCREEN_VIEWS[screen](member);

const screens = computed(() => screensOf(member));
const tabs = computed(() => tabsOf(screens.value));
</script>

<template>
  <TabsRoot
    v-if="tabs"
    class="member-screens"
    :default-value="tabs[0]"
    :unmount-on-hide="false"
  >
    <TabsList class="member-screens__bar" :aria-label="t('app.tabs.label')">
      <TabsTrigger
        v-for="screen in tabs"
        :key="screen"
        :value="screen"
        class="member-screens__tab"
      >
        <component
          :is="SCREEN_ICONS[screen]"
          class="member-screens__icon"
          aria-hidden="true"
        />
        {{ t(SCREEN_NAMES[screen]) }}
      </TabsTrigger>
    </TabsList>
    <TabsContent
      v-for="screen in tabs"
      :key="screen"
      :value="screen"
      class="member-screens__panel"
    >
      <ScreenView :screen="screen" />
    </TabsContent>
  </TabsRoot>
  <template v-else>
    <ScreenView v-for="screen in screens" :key="screen" :screen="screen" />
  </template>
</template>

<style scoped>
.member-screens {
  --bottom-bar-block-size: calc(
    var(--touch-target-primary) + var(--space-4) + env(safe-area-inset-bottom)
  );

  display: grid;
  padding-block-end: var(--bottom-bar-block-size);
}

.member-screens__panel:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.member-screens__bar {
  position: fixed;
  inset-inline: 0;
  inset-block-end: 0;
  z-index: 1;
  display: grid;
  grid-auto-columns: 1fr;
  grid-auto-flow: column;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  padding-block-end: calc(var(--space-2) + env(safe-area-inset-bottom));
  background: var(--colour-paper);
  box-shadow: var(--elevation-bar);
}

.member-screens__tab {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  justify-content: center;
  min-block-size: var(--touch-target-primary);
  padding-inline: var(--space-4);
  font: inherit;
  font-weight: var(--font-weight-strong);
  color: var(--colour-muted-ink);
  background: transparent;
  border: 2px solid transparent;
  border-radius: var(--radius);
  cursor: pointer;
}

.member-screens__tab[data-state="active"] {
  color: var(--colour-action);
  background: var(--colour-surface);
  border-color: var(--colour-action);
}

.member-screens__tab:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.member-screens__icon {
  inline-size: 1.25rem;
  block-size: 1.25rem;
}
</style>
