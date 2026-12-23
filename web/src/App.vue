<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { actingMember } from "./entry-point/v2.ts";
import HuddleScreen from "./huddle/HuddleScreen.vue";
import MemberPicker from "./members/MemberPicker.vue";
import OpeningStatus from "./shop-floor/OpeningStatus.vue";

const HUDDLES_RUN = "huddles:run";

const { t } = useI18n();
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
      <MemberPicker />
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

.app__title {
  margin: 0;
  font-size: var(--font-size-title);
}
</style>
