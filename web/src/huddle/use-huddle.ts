import { onMounted, ref } from "vue";
import {
  endHuddle,
  type HuddleEnding,
  type HuddleReading,
  readCurrentHuddle,
} from "./current-huddle.ts";

export const useHuddle = () => {
  const reading = ref<HuddleReading>();
  const ending = ref<HuddleEnding["outcome"] | "ending">();

  const read = async () => {
    reading.value = undefined;
    reading.value = await readCurrentHuddle();
  };

  const end = async (cursor: string) => {
    if (ending.value === "ending") return;
    ending.value = "ending";
    const { outcome } = await endHuddle(cursor);
    ending.value = outcome;
    if (outcome === "ended") reading.value = await readCurrentHuddle();
  };

  onMounted(read);

  return { reading, read, ending, end };
};
