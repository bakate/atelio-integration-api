import { ClipboardList, type LucideIcon, Users } from "@lucide/vue";
import type { Member, Permission } from "../entry-point/v2.ts";

const SCREENS_IN_ORDER = ["huddle", "report"] as const;

export type Screen = (typeof SCREENS_IN_ORDER)[number];

const SCREEN_PERMISSIONS = {
  huddle: "huddles:run",
  report: "tickets:report",
} as const satisfies Record<Screen, Permission>;

export const SCREEN_NAMES = {
  huddle: "app.tabs.huddle",
  report: "app.tabs.report",
} as const satisfies Record<Screen, string>;

export const SCREEN_ICONS = {
  huddle: Users,
  report: ClipboardList,
} as const satisfies Record<Screen, LucideIcon>;

export type Tabs = readonly [Screen, Screen];

export const screensOf = ({ permissions }: Member): ReadonlyArray<Screen> =>
  SCREENS_IN_ORDER.filter((screen) =>
    permissions.includes(SCREEN_PERMISSIONS[screen]),
  );

export const tabsOf = (screens: ReadonlyArray<Screen>): Tabs | undefined => {
  const [first, second] = screens;
  return first && second ? [first, second] : undefined;
};
