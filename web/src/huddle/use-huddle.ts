import { onMounted, ref } from "vue";
import { type HuddleReading, readCurrentHuddle } from "./current-huddle.ts";

export const useHuddle = () => {
  const reading = ref<HuddleReading>();

  const read = async () => {
    reading.value = undefined;
    reading.value = await readCurrentHuddle();
  };

  onMounted(read);

  return { reading, read };
};
