import type { DOMWrapper, VueWrapper } from "@vue/test-utils";
import { vi } from "vitest";
import { z } from "zod";
import type { HuddleGroup, TicketState } from "../src/huddle/current-huddle.ts";
import en from "../src/locales/en.json" with { type: "json" };
import type { Screen } from "../src/shop-floor/screens.ts";
import {
  chooseTab,
  dismissTheFirstToast,
  json,
  notAnsweredYet,
  stubV2As,
  TEAM_LEAD,
  toastsAnnounced,
  toastsShown,
} from "./app-as-member.ts";

type Shown = Readonly<{ title: string; state: TicketState }>;

/** What v2 answers the next command, as a colleague's change since the huddle may make it. */
export type V2Answer =
  "applied" | "changed by a colleague" | "not allowed" | "deleted" | "failed";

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

type Command = Readonly<{ ticket: HuddleTicket; stateAfter: TicketState }>;

const STATES_AFTER = {
  "take-on": () => "taken_on",
  resolve: () => "resolved",
  "effectiveness-verification": (outcome) =>
    outcome === "verified" ? "closed" : "taken_on",
} as const satisfies Record<string, (outcome: unknown) => TicketState>;

const isCommand = (name: string): name is keyof typeof STATES_AFTER =>
  name in STATES_AFTER;

const ANSWERS = {
  applied: ({ ticket, stateAfter }) =>
    json({ ...ticket, state: stateAfter, owner_id: 1, updated_at: CHANGED_AT }),
  "changed by a colleague": ({ ticket }) =>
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
  deleted: ({ ticket }) => json({ id: ticket.id, deleted_at: CHANGED_AT }, 410),
  failed: () =>
    json({ status: 503, title: "Unavailable", detail: "v2 is down." }, 503),
} as const satisfies Record<V2Answer, (command: Command) => Response>;

const COMMAND_PATH = /^\/v2\/tickets\/(\d+)\/([a-z-]+)$/;

const Posted = z.object({ outcome: z.string().optional() });

const outcomePosted = (init?: RequestInit) =>
  typeof init?.body === "string"
    ? Posted.parse(JSON.parse(init.body)).outcome
    : undefined;

export const createSystemUnderTest = () => {
  let shown: ReadonlyArray<HuddleTicket> = [
    huddleTicket({ title: "Guard rail missing", state: "reported" }, 0),
  ];
  let answer: V2Answer = "applied";
  let huddleRead = true;
  let commandsAnswered = true;
  let endingsSent = 0;
  let endingStatus = 201;
  const versionsSent: Array<string | null> = [];

  const v2 = stubV2As(TEAM_LEAD, (input, init) => {
    switch (input.pathname) {
      case "/v2/openapi.json":
        return Promise.resolve(json({}));
      case "/v2/huddles/current/end":
        endingsSent += 1;
        return commandsAnswered
          ? Promise.resolve(json({}, endingStatus))
          : notAnsweredYet();
      case "/v2/huddles/current":
        if (!huddleRead) return notAnsweredYet();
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
    const [, id, command = ""] = input.pathname.match(COMMAND_PATH) ?? [];
    const ticket = shown.find((each) => String(each.id) === id);
    if (!ticket || !isCommand(command)) return Promise.resolve(json({}, 404));
    versionsSent.push(new Headers(init?.headers).get("If-Match"));
    if (!commandsAnswered) return notAnsweredYet();
    const stateAfter = STATES_AFTER[command](outcomePosted(init));
    return Promise.resolve(ANSWERS[answer]({ ticket, stateAfter }));
  });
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

  const visit = async (screen: Screen) => {
    await chooseTab(opened(), screen);
    await settle();
  };

  const huddle = () => opened().get('[aria-labelledby="huddle-title"]');

  const actionButton = (title: string, action: string) => {
    const button = ticketTitled(title)
      .findAll("button")
      .find((each) => each.text() === action);
    if (!button) throw new Error(`${title} offers no ${action}.`);
    return button;
  };

  const endButton = () => {
    const button = huddle()
      .findAll("button")
      .find((each) => each.text() === en.huddle.end);
    if (!button) throw new Error("The huddle offers no way to end it.");
    return button;
  };

  const shownBusy = (button: DOMWrapper<Element>) =>
    button.attributes("aria-disabled") === "true" &&
    button.find("[data-spinner]").exists();

  return {
    givenTheHuddleShows: (...tickets: ReadonlyArray<Shown>) => {
      shown = tickets.map(huddleTicket);
    },
    givenV2Answers: (next: V2Answer) => {
      answer = next;
    },
    givenV2HasNotReadTheHuddleYet: () => {
      huddleRead = false;
    },
    givenV2FailsToEndTheHuddle: () => {
      endingStatus = 500;
    },
    givenV2HasNotAnsweredYet: () => {
      commandsAnswered = false;
    },
    givenTheHuddleOpened: async () => {
      app = await v2.openTheApp(settle);
    },
    act: async (title: string, action: string) => {
      await actionButton(title, action).trigger("click");
      await settle();
    },
    visitTheReportTabAndComeBack: async () => {
      await visit("report");
      await visit("huddle");
    },
    actWithADoubleTap: async (title: string, action: string) => {
      await actionButton(title, action).trigger("click");
      await actionButton(title, action).trigger("click");
      await settle();
    },
    end: async () => {
      await endButton().trigger("click");
      await settle();
    },
    endingNotice: () => huddle().get('[role="alert"]').text(),
    endWithADoubleTap: async () => {
      await endButton().trigger("click");
      await endButton().trigger("click");
      await settle();
    },
    actionShownBusy: (title: string, action: string) =>
      shownBusy(actionButton(title, action)),
    endShownBusy: () => shownBusy(endButton()),
    endingsSent: () => endingsSent,
    skeletonTiles: () => huddle().findAll('[data-shape="tile"]').length,
    skeletonTicketCards: () => huddle().findAll('[data-shape="ticket"]').length,
    loadingAnnounced: () => huddle().get("[data-loading-sentence]").text(),
    actionsOfferedOn: (title: string) =>
      ticketTitled(title)
        .findAll("button")
        .map((button) => button.text()),
    emptyStateOf: (group: HuddleGroup) =>
      opened().get(`#huddle-${group} .huddle__empty`).text(),
    stateShownOn: (title: string) =>
      ticketTitled(title).get(".status-pill").text(),
    noticeOn: (title: string): string | undefined => {
      const notice = ticketTitled(title).find('[role="status"]');
      return notice.exists() ? notice.text() : undefined;
    },
    toasts: () => toastsShown(opened()),
    toastsAnnounced: () => toastsAnnounced(opened()),
    dismissTheToast: async () => {
      await dismissTheFirstToast(opened());
      await settle();
    },
    versionsSent: (): ReadonlyArray<string | null> => versionsSent,
    versionShown: `"${SHOWN_AT}"`,
    [Symbol.dispose]: () => {
      app?.unmount();
      vi.unstubAllGlobals();
    },
  };
};
