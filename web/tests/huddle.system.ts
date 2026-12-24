import { mount, type DOMWrapper, type VueWrapper } from "@vue/test-utils";
import { vi } from "vitest";
import type { HuddleGroup, TicketState } from "../src/huddle/current-huddle.ts";

type Shown = Readonly<{ title: string; state: TicketState }>;

/** What v2 answers the next command, as a colleague's change since the huddle may make it. */
export type V2Answer =
  "applied" | "changed by a colleague" | "not allowed" | "deleted";

const TEAM_LEAD = {
  id: 1,
  name: "Robin Martin",
  role: "team_lead",
  permissions: ["tickets:read", "huddles:run"],
  branch: { node_id: 58, name: "Packaging" },
} as const;

const SHOWN_AT = "2026-12-22T14:12:00Z";
const CHANGED_AT = "2026-12-23T08:01:12.345678Z";

const huddleTicket = ({ title, state }: Shown, index: number) => ({
  id: 1000 + index,
  node_id: TEAM_LEAD.branch.node_id,
  category: "safety",
  title,
  state,
  owner_id: null,
  reported_at: SHOWN_AT,
  updated_at: SHOWN_AT,
});

type HuddleTicket = ReturnType<typeof huddleTicket>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const ANSWERS = {
  applied: (ticket) =>
    json({ ...ticket, state: "taken_on", owner_id: 1, updated_at: CHANGED_AT }),
  "changed by a colleague": (ticket) =>
    json(
      {
        status: 412,
        title: "Ticket changed since you read it",
        detail: "Someone changed the ticket.",
        ticket: {
          ...ticket,
          state: "taken_on",
          owner_id: 7,
          updated_at: CHANGED_AT,
        },
      },
      412,
    ),
  "not allowed": () =>
    json(
      { status: 409, title: "Not allowed", detail: "The ticket is closed." },
      409,
    ),
  deleted: (ticket) => json({ id: ticket.id, deleted_at: CHANGED_AT }, 410),
} as const satisfies Record<V2Answer, (ticket: HuddleTicket) => Response>;

const COMMAND_PATH = /^\/v2\/tickets\/(\d+)\/[a-z-]+$/;

export const createSystemUnderTest = () => {
  let shown: ReadonlyArray<HuddleTicket> = [
    huddleTicket({ title: "Guard rail missing", state: "reported" }, 0),
  ];
  let answer: V2Answer = "applied";
  const versionsSent: Array<string | null> = [];

  const fakeEntryPoint = (input: URL, init?: RequestInit) => {
    switch (input.pathname) {
      case "/v2/openapi.json":
        return Promise.resolve(json({}));
      case "/v2/members":
        return Promise.resolve(json({ data: [TEAM_LEAD] }));
      case "/v2/demo-sessions":
        return Promise.resolve(json({ token: "team lead" }));
      case "/v2/me":
        return Promise.resolve(json(TEAM_LEAD));
      case "/v2/huddles/current":
        return Promise.resolve(
          json({
            new: shown,
            stalled: [],
            verification_due: [],
            deleted: [],
            other_count: 0,
            last_huddle: null,
            cursor: "cursor",
          }),
        );
    }
    const [, id] = input.pathname.match(COMMAND_PATH) ?? [];
    const ticket = shown.find((each) => String(each.id) === id);
    if (!ticket) return Promise.resolve(json({}, 404));
    versionsSent.push(new Headers(init?.headers).get("If-Match"));
    return Promise.resolve(ANSWERS[answer](ticket));
  };
  vi.stubGlobal("fetch", vi.fn(fakeEntryPoint));
  let app: VueWrapper | undefined;

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  const opened = (): VueWrapper => {
    if (!app) throw new Error("Open the app first.");
    return app;
  };

  const ticketTitled = (title: string): DOMWrapper<Element> => {
    const found = opened()
      .get('[aria-labelledby="huddle-title"]')
      .findAll("li")
      .find((item) => item.text().includes(title));
    if (!found) throw new Error(`The huddle shows no ticket titled ${title}.`);
    return found;
  };

  return {
    givenTheHuddleShows: (...tickets: ReadonlyArray<Shown>) => {
      shown = tickets.map(huddleTicket);
    },
    givenV2Answers: (next: V2Answer) => {
      answer = next;
    },
    givenTheHuddleOpened: async () => {
      vi.resetModules();
      const [{ default: App }, { i18n }] = await Promise.all([
        import("../src/App.vue"),
        import("../src/i18n.ts"),
      ]);
      app = mount(App, { global: { plugins: [i18n] } });
      await settle();
      const teamLead = opened()
        .findAll("li button")
        .find((button) => button.text().startsWith(TEAM_LEAD.name));
      if (!teamLead) throw new Error("The app offers no team lead to pick.");
      await teamLead.trigger("click");
      await settle();
    },
    act: async (title: string, action: string) => {
      const button = ticketTitled(title)
        .findAll("button")
        .find((each) => each.text() === action);
      if (!button) throw new Error(`${title} offers no ${action}.`);
      await button.trigger("click");
      await settle();
    },
    actionsOfferedOn: (title: string) =>
      ticketTitled(title)
        .findAll("button")
        .map((button) => button.text()),
    emptyStateOf: (group: HuddleGroup) =>
      opened().get(`#huddle-${group} .huddle__empty`).text(),
    noticeOn: (title: string) =>
      ticketTitled(title).get('[role="status"]').text(),
    versionsSent: (): ReadonlyArray<string | null> => versionsSent,
    versionShown: `"${SHOWN_AT}"`,
    [Symbol.dispose]: () => {
      app?.unmount();
      vi.unstubAllGlobals();
    },
  };
};
