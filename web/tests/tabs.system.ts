import type { VueWrapper } from "@vue/test-utils";
import { IDBFactory } from "fake-indexeddb";
import { vi } from "vitest";
import en from "../src/locales/en.json" with { type: "json" };
import type { MemberAsSent } from "../src/entry-point/v2.ts";
import type { Screen } from "../src/shop-floor/screens.ts";
import {
  chooseTab,
  json,
  OPERATOR,
  stubV2As,
  tabNameOf,
  tabsOn,
  TEAM_LEAD,
} from "./app-as-member.ts";
import { FAKED_TIMERS, nextTurns } from "./indexed-db.ts";

const EMPTY_HUDDLE = {
  new: [],
  stalled: [],
  verification_due: [],
  deleted: [],
  other_count: 0,
  last_huddle: null,
  cursor: "cursor",
};

const answerTheScreens = (member: MemberAsSent) =>
  stubV2As(member, (input) => {
    switch (input.pathname) {
      case "/v2/lines":
        return Promise.resolve(
          json({ data: [{ node_id: member.branch.node_id, name: "Line 1" }] }),
        );
      case "/v2/huddles/current":
        return Promise.resolve(json(EMPTY_HUDDLE));
      default:
        return Promise.resolve(json({}));
    }
  });

export const createSystemUnderTest = () => {
  vi.useFakeTimers({ toFake: [...FAKED_TIMERS] });
  vi.stubGlobal("indexedDB", new IDBFactory());
  let app: VueWrapper | undefined;

  const opened = (): VueWrapper => {
    if (!app) throw new Error("Open the app first.");
    return app;
  };

  const tabs = () => tabsOn(opened());

  const isShown = (element: Element) => !element.closest("[hidden]");

  const openTheAppAs = async (member: MemberAsSent) => {
    app = await answerTheScreens(member).openTheApp(nextTurns);
  };

  return {
    givenTheTeamLeadActing: () => openTheAppAs(TEAM_LEAD),
    givenTheOperatorActing: () => openTheAppAs(OPERATOR),
    givenATeamLeadGrantedAPermissionTheAppDoesNotKnow: () =>
      openTheAppAs({
        ...TEAM_LEAD,
        permissions: [...TEAM_LEAD.permissions, "tickets:archive"],
      }),
    givenADraftTitled: async (title: string) => {
      await opened().get("#report-title").setValue(title);
      await nextTurns();
    },
    chooseTab: async (screen: Screen) => {
      await chooseTab(opened(), screen);
      await nextTurns();
    },
    tabsOffered: () => tabs().map((tab) => tab.text()),
    tabSelected: () =>
      tabs()
        .filter((tab) => tab.attributes("aria-selected") === "true")
        .map((tab) => tab.text()),
    screensShown: () =>
      opened()
        .findAll("h2")
        .filter((heading) => isShown(heading.element))
        .map((heading) => heading.text()),
    titleTyped: () =>
      opened().get<HTMLInputElement>("#report-title").element.value,
    tabName: tabNameOf,
    huddleTitle: en.huddle.title,
    reportHeading: en.report.heading,
    [Symbol.dispose]: () => {
      app?.unmount();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  };
};
