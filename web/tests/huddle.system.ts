import type { DOMWrapper, VueWrapper } from "@vue/test-utils";
import { vi } from "vitest";
import { z } from "zod";
import {
  HUDDLE_GROUPS,
  type GroupWithStates,
  type HuddleGroup,
  type TicketState,
} from "../src/huddle/current-huddle.ts";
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

const huddleTicket = ({ title, state }: Shown, id: number) => ({
  id,
  node_id: TEAM_LEAD.branch.node_id,
  category: "safety",
  title,
  state,
  owner_id: null,
  reported_at: SHOWN_AT,
  updated_at: SHOWN_AT,
});

type HuddleTicket = ReturnType<typeof huddleTicket>;

const GROUP_NAMES = {
  new: en.huddle.groups.new,
  stalled: en.huddle.groups.stalled,
  verification_due: en.huddle.groups.verificationDue,
  deleted: en.huddle.groups.deleted,
} as const satisfies Record<HuddleGroup, string>;

const TILE_NAMES = [
  en.huddle.all,
  ...HUDDLE_GROUPS.map((group) => GROUP_NAMES[group]),
];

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

const EndingPosted = z.object({ cursor: z.string() });

const outcomePosted = (init?: RequestInit) =>
  typeof init?.body === "string"
    ? Posted.parse(JSON.parse(init.body)).outcome
    : undefined;

export const createSystemUnderTest = () => {
  let ticketsMade = 0;
  const makeTickets = (tickets: ReadonlyArray<Shown>) =>
    tickets.map((ticket) => huddleTicket(ticket, 1000 + ticketsMade++));
  let shown: Readonly<Record<GroupWithStates, ReadonlyArray<HuddleTicket>>> = {
    new: makeTickets([{ title: "Guard rail missing", state: "reported" }]),
    stalled: [],
    verification_due: [],
  };
  let deleted: ReadonlyArray<Readonly<{ id: number; title: string }>> = [];
  let huddleReadings = 0;
  let answer: V2Answer = "applied";
  let huddleRead = true;
  let commandsAnswered = true;
  const cursorsSent: Array<string> = [];
  let endingStatus = 201;
  const versionsSent: Array<string | null> = [];

  const v2 = stubV2As(TEAM_LEAD, (input, init) => {
    switch (input.pathname) {
      case "/v2/openapi.json":
        return Promise.resolve(json({}));
      case "/v2/huddles/current/end":
        cursorsSent.push(
          EndingPosted.parse(JSON.parse(String(init?.body))).cursor,
        );
        return commandsAnswered
          ? Promise.resolve(
              json(
                { ended_at: CHANGED_AT, ran_by: { name: TEAM_LEAD.name } },
                endingStatus,
              ),
            )
          : notAnsweredYet();
      case "/v2/huddles/current":
        huddleReadings += 1;
        if (!huddleRead) return notAnsweredYet();
        return Promise.resolve(
          json({
            ...shown,
            deleted: deleted.map(({ id, title }) => ({
              id,
              category: "safety",
              title,
            })),
            other_count: 0,
            last_huddle: null,
            cursor: "cursor",
          }),
        );
    }
    const [, id, command = ""] = input.pathname.match(COMMAND_PATH) ?? [];
    const ticket = Object.values(shown)
      .flat()
      .find((each) => String(each.id) === id);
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

  const tiles = () =>
    huddle()
      .get(`[role="group"][aria-label="${en.huddle.toReview}"]`)
      .findAll("button");

  // A tile reads its name, then its count.
  const nameOfTile = (tile: DOMWrapper<Element>) =>
    TILE_NAMES.find((name) => tile.text().startsWith(name));

  const tileNamed = (name: string) => {
    const tile = tiles().find((each) => nameOfTile(each) === name);
    if (!tile) throw new Error(`The huddle shows no tile named ${name}.`);
    return tile;
  };

  const recapItems = () =>
    huddle().findAll('[aria-labelledby="huddle-recap-title"] li');

  const shownBusy = (button: DOMWrapper<Element>) =>
    button.attributes("aria-disabled") === "true" &&
    button.find("[data-spinner]").exists();

  return {
    givenTheHuddleShows: (...tickets: ReadonlyArray<Shown>) => {
      shown = { ...shown, new: makeTickets(tickets) };
    },
    givenTheHuddleShowsDeleted: (...titles: ReadonlyArray<string>) => {
      deleted = titles.map((title) => ({ id: 1000 + ticketsMade++, title }));
    },
    givenTheGroupShows: (
      group: GroupWithStates,
      ...tickets: ReadonlyArray<Shown>
    ) => {
      shown = { ...shown, [group]: makeTickets(tickets) };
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
    endingsSent: () => cursorsSent.length,
    cursorsSent: (): ReadonlyArray<string> => cursorsSent,
    recap: (): ReadonlyArray<string> => recapItems().map((item) => item.text()),
    startTheNextHuddle: async () => {
      const button = huddle()
        .findAll("button")
        .find((each) => each.text() === en.huddle.recap.next);
      if (!button) throw new Error("The recap offers no next huddle.");
      await button.trigger("click");
      await settle();
    },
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
    pillsShownOn: (title: string): ReadonlyArray<string> =>
      ticketTitled(title)
        .findAll(".status-pill")
        .map((pill) => pill.text()),
    chooseTile: async (name: string) => {
      await tileNamed(name).trigger("click");
      await settle();
    },
    tileSelected: (): ReadonlyArray<string | undefined> =>
      tiles()
        .filter((tile) => tile.attributes("aria-pressed") === "true")
        .map(nameOfTile),
    groupsShown: (): ReadonlyArray<string> =>
      huddle()
        .findAll("section[id] > h3")
        .map((title) => title.text()),
    progress: () => huddle().get("output").text(),
    huddleReadings: () => huddleReadings,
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
