import { mount, type VueWrapper } from "@vue/test-utils";
import { vi } from "vitest";
import { z } from "zod";

const TEAM_LEAD = {
  id: 1,
  name: "Robin Martin",
  role: "team_lead",
  permissions: ["tickets:read", "huddles:run"],
  branch: { node_id: 4, name: "Preparation" },
} as const;
const OPERATOR = {
  id: 2,
  name: "Lou Mercier",
  role: "operator",
  permissions: ["tickets:read"],
  branch: { node_id: 5, name: "Line 1" },
} as const;
const MEMBERS = [TEAM_LEAD, OPERATOR] as const;

export type Picked = "team lead" | "operator";

const PICKED = {
  "team lead": TEAM_LEAD,
  operator: OPERATOR,
} as const satisfies Record<Picked, (typeof MEMBERS)[number]>;

const DemoSessionRequest = z.object({ member_id: z.number() });

const json = (body: unknown) => new Response(JSON.stringify(body));

const answerAfter = (seconds: number, answer: () => Response) =>
  new Promise<Response>((resolve) =>
    setTimeout(() => resolve(answer()), seconds * 1000),
  );

export const createSystemUnderTest = () => {
  vi.useFakeTimers();
  const secondsToOpen = new Map<number, number>();
  const fakeEntryPoint = (input: URL, init?: RequestInit) => {
    const authorization = new Headers(init?.headers).get("Authorization");
    switch (input.pathname) {
      case "/v2/members":
        return Promise.resolve(json({ data: MEMBERS }));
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
    actingMember: () => opened().get('[aria-live="polite"]:last-child').text(),
    nameOf: (picked: Picked) => PICKED[picked].name,
    [Symbol.dispose]: () => {
      app?.unmount();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  };
};
