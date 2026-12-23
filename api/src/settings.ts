import { appOrigin } from "./app-origin.ts";
import { type V1Service, v1Service } from "./v1-proxy.ts";

export type Settings = Readonly<{ v1: V1Service; appOrigin: string }>;

export const readSettings = (): Settings => ({
  v1: v1Service(),
  appOrigin: appOrigin(),
});
