<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import ToastStack from "./design/ToastStack.vue";
import { actingMember } from "./entry-point/v2.ts";
import MemberHeader from "./members/MemberHeader.vue";
import MemberPicker from "./members/MemberPicker.vue";
import MemberScreens from "./shop-floor/MemberScreens.vue";
import NetworkIndicator from "./shop-floor/NetworkIndicator.vue";
import OpeningStatus from "./shop-floor/OpeningStatus.vue";

const { t } = useI18n();
const changingMember = ref(false);
const memberInHeader = computed(() =>
  changingMember.value ? undefined : actingMember.value,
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
      <MemberScreens
        v-if="actingMember"
        :key="actingMember.id"
        :member="actingMember"
      />
    </OpeningStatus>
    <ToastStack />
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
