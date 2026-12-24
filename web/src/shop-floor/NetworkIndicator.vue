<script setup lang="ts">
import { Wifi, WifiOff } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import StatusPill from "../design/StatusPill.vue";
import { reportsInTheSendQueue } from "../report/use-report-form.ts";
import { useNetwork } from "./use-network.ts";

const { t } = useI18n();
const { online } = useNetwork();

// One live region whose words change: a status inserted anew may go unannounced.
const indicator = computed(() =>
  online.value
    ? ({ icon: Wifi, tone: "success", label: t("network.online") } as const)
    : ({
        icon: WifiOff,
        tone: "danger",
        label: t("network.offline", reportsInTheSendQueue.value),
      } as const),
);
</script>

<template>
  <StatusPill
    role="status"
    class="network"
    :icon="indicator.icon"
    :label="indicator.label"
    :tone="indicator.tone"
  />
</template>

<style scoped>
.network {
  justify-self: start;
}
</style>
