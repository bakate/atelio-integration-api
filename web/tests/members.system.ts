import { mount, type VueWrapper } from "@vue/test-utils";
import { vi } from "vitest";
import { z } from "zod";
import { i18n } from "../src/i18n.ts";
import en from "../src/locales/en.json" with { type: "json" };
import type { Member } from "../src/entry-point/v2.ts";
import { ROLE_NAMES } from "../src/members/member-description.ts";
import { json, notAnsweredYet, OPERATOR, TEAM_LEAD } from "./app-as-member.ts";

const MEMBERS = [TEAM_LEAD, OPERATOR];

export type Picked = "team lead" | "operator";

const PICKED = {
  "team lead": TEAM_LEAD,
  operator: OPERATOR,
} as const satisfies Record<Picked, Member>;

const { t } = i18n.global;

const describe = ({ name, role, branch }: Member) =>
  t("members.member", { name, role: t(ROLE_NAMES[role]), branch: branch.name });

const DemoSessionRequest = z.object({ member_id: z.number() });

const answerAfter = (seconds: number, answer: () => Response) =>
  new Promise<Response>((resolve) =>
    setTimeout(() => resolve(answer()), seconds * 1000),
  );

export const createSystemUnderTest = () => {
  vi.useFakeTimers();
  const secondsToOpen = new Map<number, number>();
  let membersListed = true;
  const fakeEntryPoint = (input: URL, init?: RequestInit) => {
    const authorization = new Headers(init?.headers).get("Authorization");
    switch (input.pathname) {
      case "/v2/members":
        return membersListed
          ? Promise.resolve(json({ data: MEMBERS }))
          : notAnsweredYet();
      case "/v2/demo-sessions": {
        const { member_id } = DemoSessionRequest.parse(
          JSON.parse(String(init?.body)),
        );
        return answerAfter(secondsToOpen.get(member_id) ?? 0, () =>
          json({ token: String(member_id) }),
        );
      }
      case "/v2/me":
        return Promise.resolve(
          json(MEMBERS.find(({ id }) => `Member ${id}` === authorization)),
        );
      default:
        return Promise.resolve(json({}));
    }
  };
  vi.stubGlobal("fetch", vi.fn(fakeEntryPoint));
  let app: VueWrapper | undefined;

  const opened = (): VueWrapper => {
    if (!app) throw new Error("Open the app first.");
    return app;
  };

  const pick = (picked: Picked) =>
    opened()
      .findAll("li button")
      .find((button) => button.text().startsWith(PICKED[picked].name))
      ?.trigger("click");

  return {
    givenOpeningASessionTakes: (picked: Picked, seconds: number) => {
      secondsToOpen.set(PICKED[picked].id, seconds);
    },
    givenV2HasNotListedTheMembersYet: () => {
      membersListed = false;
    },
    givenTheAppOpened: async () => {
      // A new app, so that no session is left from another scenario.
      vi.resetModules();
      const [{ default: App }, { i18n }] = await Promise.all([
        import("../src/App.vue"),
        import("../src/i18n.ts"),
      ]);
      app = mount(App, { global: { plugins: [i18n] } });
      await vi.advanceTimersByTimeAsync(0);
    },
    pickOneThenTheOther: async (first: Picked, second: Picked) => {
      await pick(first);
      await pick(second);
      await vi.runAllTimersAsync();
    },
    pick: async (picked: Picked) => {
      await pick(picked);
      await vi.runAllTimersAsync();
    },
    change: async () => {
      await opened()
        .findAll("header button")
        .find((button) => button.text() === en.members.change)
        ?.trigger("click");
      await vi.runAllTimersAsync();
    },
    header: () => opened().find("header").text(),
    membersListed: () =>
      opened()
        .findAll("li button")
        .map((button) => button.text()),
    screen: () => opened().text(),
    skeletonMembers: () => opened().findAll('[data-shape="member"]').length,
    loadingAnnounced: () =>
      opened()
        .get('[aria-labelledby="member-picker-title"] [data-loading-sentence]')
        .text(),
    actingAs: (picked: Picked) =>
      t("members.acting", { member: describe(PICKED[picked]) }),
    synthetic: () => en.members.synthetic,
    listingMembers: () => en.members.listing,
    nameOf: (picked: Picked) => PICKED[picked].name,
    [Symbol.dispose]: () => {
      app?.unmount();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  };
};
