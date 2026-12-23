<script setup lang="ts">
import { useI18n } from "vue-i18n";
import MemberPicker from "./members/MemberPicker.vue";
import OpeningStatus from "./shop-floor/OpeningStatus.vue";

const { t } = useI18n();
</script>

<template>
  <main class="app">
    <h1 class="app__title">{{ t("app.title") }}</h1>
    <OpeningStatus>
      <MemberPicker />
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
