import { LOCAL_APP_ORIGIN } from "../src/app-origin.ts";
import type { Settings } from "../src/settings.ts";
import { SYSTEM_CLOCK } from "../src/time.ts";
import { V1_DOWN } from "./v1-service.ts";

export const TEST_SETTINGS: Settings = {
  v1: V1_DOWN,
  appOrigin: LOCAL_APP_ORIGIN,
  clock: SYSTEM_CLOCK,
};
