import { appOrigin } from "./app-origin.ts";
import { type V1Service, v1Service } from "./v1-proxy.ts";
import { type Clock, SYSTEM_CLOCK } from "./time.ts";

export type Settings = Readonly<
  { v1: V1Service; appOrigin: string; clock: Clock }
>;

export const readSettings = (): Settings => ({
  v1: v1Service(),
  appOrigin: appOrigin(),
  clock: SYSTEM_CLOCK,
});
