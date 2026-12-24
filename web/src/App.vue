<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { actingMember } from "./entry-point/v2.ts";
import HuddleScreen from "./huddle/HuddleScreen.vue";
import MemberHeader from "./members/MemberHeader.vue";
import MemberPicker from "./members/MemberPicker.vue";
import ReportForm from "./report/ReportForm.vue";
import NetworkIndicator from "./shop-floor/NetworkIndicator.vue";
import OpeningStatus from "./shop-floor/OpeningStatus.vue";

const HUDDLES_RUN = "huddles:run";
const TICKETS_REPORT = "tickets:report";

const { t } = useI18n();
const changingMember = ref(false);
const memberInHeader = computed(() =>
  changingMember.value ? undefined : actingMember.value,
);
const reporter = computed(() =>
  actingMember.value?.permissions.includes(TICKETS_REPORT)
    ? actingMember.value
    : undefined,
);
const teamLead = computed(() =>
  actingMember.value?.permissions.includes(HUDDLES_RUN)
    ? actingMember.value
    : undefined,
);
</script>

<template>
  <main class="app">
    <h1 class="app__title">{{ t("app.title") }}</h1>
    <OpeningStatus>
      <header class="app__header">
        <NetworkIndicator />
        <MemberHeader
          v-if="memberInHeader"
          :member="memberInHeader"
          @change="changingMember = true"
        />
      </header>
      <MemberPicker v-if="!memberInHeader" @picked="changingMember = false" />
      <ReportForm
        v-if="reporter"
        :key="reporter.id"
        :member-id="reporter.id"
        :member-node-id="reporter.branch.node_id"
      />
      <HuddleScreen
        v-if="teamLead"
        :key="teamLead.id"
        :zone="teamLead.branch.name"
      />
    </OpeningStatus>
  </main>
</template>

<style scoped>
.app {
  display: grid;
  gap: var(--space-6);
  max-inline-size: 48rem;
  margin-inline: auto;
  padding: var(--space-6) var(--space-4);
}

.app__header {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  background: var(--colour-surface);
  border-radius: var(--radius);
}

.app__title {
  margin: 0;
  font-size: var(--font-size-title);
}
</style>
