import { computed, onMounted, onUnmounted, ref } from "vue";
import { wakeTheShopFloor } from "./entry-point.ts";
import { describeOpening, type Opening } from "./opening.ts";

const CLOCK_MILLISECONDS = 1000;

export const useOpening = () => {
  const opening = ref<Opening>({
    stage: "calling",
    startedAt: performance.now(),
  });
  const now = ref(performance.now());
  let clock: ReturnType<typeof setInterval> | undefined;

  const stopClock = () => clearInterval(clock);

  const open = async () => {
    const startedAt = performance.now();
    opening.value = { stage: "calling", startedAt };
    now.value = startedAt;
    clock = setInterval(() => {
      now.value = performance.now();
    }, CLOCK_MILLISECONDS);
    const { outcome } = await wakeTheShopFloor();
    stopClock();
    opening.value = { stage: outcome };
  };

  onMounted(open);
  onUnmounted(stopClock);

  return {
    view: computed(() => describeOpening(opening.value, now.value)),
    retry: open,
  };
};
