<script setup lang="ts">
import { Wifi, WifiOff } from "@lucide/vue";
import { useI18n } from "vue-i18n";
import { reportsInTheSendQueue } from "../report/use-report-form.ts";
import { useNetwork } from "./use-network.ts";

const { t } = useI18n();
const { online } = useNetwork();
</script>

<template>
  <p role="status" class="network" :data-online="online">
    <template v-if="online">
      <Wifi aria-hidden="true" class="network__icon" />
      {{ t("network.online") }}
    </template>
    <template v-else>
      <WifiOff aria-hidden="true" class="network__icon" />
      {{ t("network.offline", reportsInTheSendQueue) }}
    </template>
  </p>
</template>

<style scoped>
.network {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  justify-self: start;
  margin: 0;
  padding: var(--space-1) var(--space-3);
  font-size: 0.875rem;
  font-weight: var(--font-weight-strong);
  color: var(--colour-ready);
  background: var(--colour-paper);
  border-radius: 999px;
}

.network[data-online="false"] {
  color: var(--colour-failed);
}

.network__icon {
  flex: none;
  inline-size: 1rem;
  block-size: 1rem;
}
</style>
