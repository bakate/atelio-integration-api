<script setup lang="ts">
import { useI18n } from "vue-i18n";
import AppButton from "../design/AppButton.vue";
import ProgressBar from "../design/ProgressBar.vue";
import { type OpeningView, USUAL_WAKE_UP_SECONDS } from "./opening.ts";
import { useOpening } from "./use-opening.ts";

const STATUS_MESSAGES = {
  connecting: "opening.connecting",
  "waking up": "opening.wakingUp",
  "longer than usual": "opening.longerThanUsual",
  ready: "opening.ready",
  failed: "opening.failed",
} as const satisfies Record<OpeningView["shown"], string>;

const { t } = useI18n();
const { view, retry } = useOpening();
</script>

<template>
  <section class="opening" :data-shown="view.shown">
    <p role="status" class="opening__status">
      {{ t(STATUS_MESSAGES[view.shown]) }}
    </p>
    <template v-if="'waitedSeconds' in view">
      <p class="opening__why">
        {{ t("opening.whyWakingUp", { usual: USUAL_WAKE_UP_SECONDS }) }}
      </p>
      <ProgressBar
        :value="view.progress"
        :max="USUAL_WAKE_UP_SECONDS"
        :label="t('opening.progressLabel')"
        :value-text="
          t('opening.waited', {
            seconds: view.waitedSeconds,
            usual: USUAL_WAKE_UP_SECONDS,
          })
        "
      />
    </template>
    <AppButton v-if="view.shown === 'failed'" @click="retry">{{
      t("opening.retry")
    }}</AppButton>
  </section>
  <slot v-if="view.shown === 'ready'" />
</template>

<style scoped>
.opening {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-6);
  background: var(--colour-surface);
  border-radius: var(--radius);
}

.opening__status {
  margin: 0;
  font-weight: var(--font-weight-strong);
}

.opening[data-shown="ready"] .opening__status {
  color: var(--colour-ready);
}

.opening[data-shown="failed"] .opening__status {
  color: var(--colour-failed);
}

.opening__why {
  margin: 0;
  color: var(--colour-muted-ink);
}

.opening :deep(.app-button) {
  justify-self: start;
}
</style>
