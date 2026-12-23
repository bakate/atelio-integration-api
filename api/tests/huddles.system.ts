import { assertEquals, assertExists } from "@std/assert";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../src/database.ts";
import { encodeCursor } from "../src/cursor.ts";
import { HUDDLES_RUN } from "../src/huddles.ts";
import { huddle, ticket } from "../src/schema.ts";
import { authorize } from "../src/scope.ts";
import { type Caller, createCallers } from "./callers.ts";
import {
  createSiteHierarchy,
  type EnrolledMember,
  enrolMember,
  MEMBER_NAME,
  nodeIdOf,
  type NodeName,
} from "./site-hierarchy.ts";
import {
  openSharedTestDatabase,
  openTestDatabase,
  type TestDatabase,
} from "./test-database.ts";

export const ZONE = "Dairy > Site A > Packaging";
export const LINE = "Dairy > Site A > Packaging > Line 1";

export const TEAM_LEAD = MEMBER_NAME;
export const COLLEAGUE = "Dominique Leroy";

type Category = (typeof ticket.category.enumValues)[number];

type Ago = Temporal.Duration;

export const hours = (count: number): Ago =>
  Temporal.Duration.from({ hours: count });
export const days = (count: number): Ago => hours(count * 24);

const Titled = z.looseObject({ id: z.int(), title: z.string() });
const EndedHuddle = z.object({
  ended_at: z.string(),
  ran_by: z.object({ id: z.int(), name: z.string() }),
});
const CurrentHuddle = z.object({
  new: z.array(Titled),
  stalled: z.array(Titled),
  verification_due: z.array(Titled),
  deleted: z.array(Titled),
  other_count: z.int(),
  last_huddle: EndedHuddle.nullable(),
  cursor: z.string(),
});

export type OpenedHuddle = Readonly<{
  caller: Caller;
  cursor: string;
  new: ReadonlyArray<string>;
  stalled: ReadonlyArray<string>;
  verificationDue: ReadonlyArray<string>;
  deleted: ReadonlyArray<string>;
  otherCount: number;
  lastHuddle?: Readonly<{ endedAt: string; ranBy: string }>;
}>;

const FIRST_TICKET_ID = 100;

const createSystemOn = async (testDatabase: TestDatabase) => {
  const { database } = testDatabase;
  await createSiteHierarchy(database);
  const { connectClient, pickMember } = createCallers(database);
  const now = Temporal.Now.instant();
  const ago = (duration: Ago): string => now.subtract(duration).toString();
  let nextTicketId = FIRST_TICKET_ID;

  const recordTicket = async (
    { title, state, reported, changed = reported, deleted, category, on }:
      Readonly<{
        title: string;
        state: (typeof ticket.state.enumValues)[number];
        reported: Ago;
        changed?: Ago;
        deleted?: Ago;
        category?: Category;
        on?: NodeName;
      }>,
  ): Promise<void> => {
    await database.insert(ticket).values({
      id: nextTicketId++,
      nodeId: nodeIdOf(on ?? LINE),
      category: category ?? "quality",
      title,
      state,
      reportedAt: ago(reported),
      updatedAt: ago(deleted ?? changed),
      deletedAt: deleted && ago(deleted),
    });
  };

  // Reported as v2 will report it: at the time of the write, never earlier than its transaction.
  const reportTicketNowIn = async (writer: Database, title: string) => {
    await writer.insert(ticket).values({
      id: nextTicketId++,
      nodeId: nodeIdOf(LINE),
      category: "quality",
      title,
      state: "reported",
      reportedAt: sql`clock_timestamp()`,
      updatedAt: sql`clock_timestamp()`,
    });
  };

  const askForHuddle = async (caller: Caller) => {
    const response = await caller.request("/v2/huddles/current");
    return { status: response.status, body: await response.json() };
  };

  const openHuddle = async (caller: Caller): Promise<OpenedHuddle> => {
    const { status, body } = await askForHuddle(caller);
    assertEquals(status, 200, JSON.stringify(body));
    const groups = CurrentHuddle.parse(body);
    const titlesOf = (group: ReadonlyArray<{ title: string }>) =>
      group.map(({ title }) => title);
    return {
      caller,
      cursor: groups.cursor,
      new: titlesOf(groups.new),
      stalled: titlesOf(groups.stalled),
      verificationDue: titlesOf(groups.verification_due),
      deleted: titlesOf(groups.deleted),
      otherCount: groups.other_count,
      lastHuddle: groups.last_huddle
        ? {
          endedAt: groups.last_huddle.ended_at,
          ranBy: groups.last_huddle.ran_by.name,
        }
        : undefined,
    };
  };

  const endHuddle = async (
    { caller, cursor }: Readonly<{ caller: Caller; cursor: unknown }>,
  ) => {
    const response = await caller.request("/v2/huddles/current/end", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cursor }),
    });
    const body = await response.json();
    const ended = EndedHuddle.safeParse(body);
    return {
      status: response.status,
      body,
      ended: ended.success
        ? { endedAt: ended.data.ended_at, ranBy: ended.data.ran_by.name }
        : undefined,
    };
  };

  const teamLead = await enrolMember(database, {
    role: "team_lead",
    node: ZONE,
  });
  const colleague = await enrolMember(database, {
    role: "team_lead",
    node: ZONE,
    name: COLLEAGUE,
  });
  const teamLeadNamed = {
    [TEAM_LEAD]: teamLead,
    [COLLEAGUE]: colleague,
  } as const satisfies Record<string, EnrolledMember>;
  type TeamLeadName = keyof typeof teamLeadNamed;

  const system = {
    givenTicketReported: (
      title: string,
      { ago, category, on }: Readonly<
        { ago: Ago; category?: Category; on?: NodeName }
      >,
    ) =>
      recordTicket({ title, state: "reported", reported: ago, category, on }),
    givenTicketTakenOn: (
      title: string,
      { unchangedFor, category, reported = days(30) }: Readonly<
        { unchangedFor: Ago; category?: Category; reported?: Ago }
      >,
    ) =>
      recordTicket({
        title,
        state: "taken_on",
        reported,
        changed: unchangedFor,
        category,
      }),
    givenTicketResolved: (
      title: string,
      { resolvedFor }: Readonly<{ resolvedFor: Ago }>,
    ) =>
      recordTicket({
        title,
        state: "resolved",
        reported: days(30),
        changed: resolvedFor,
      }),
    givenTicketClosed: (title: string) =>
      recordTicket({
        title,
        state: "closed",
        reported: days(30),
        changed: days(20),
      }),
    givenTicketDeleted: (title: string, { ago }: Readonly<{ ago: Ago }>) =>
      recordTicket({
        title,
        state: "reported",
        reported: days(30),
        deleted: ago,
      }),
    givenLastHuddleEnded: async ({ ago: endedAgo }: Readonly<{ ago: Ago }>) => {
      const endedAt = ago(endedAgo);
      await database.insert(huddle).values({
        nodeId: nodeIdOf(ZONE),
        ranById: teamLead.id,
        endedAt,
        cursorUpdatedAt: endedAt,
        cursorTicketId: 0,
      });
    },
    reportTicketNow: (title: string) => reportTicketNowIn(database, title),
    takeOnTicketNow: async (title: string) => {
      await database.update(ticket).set({ state: "taken_on" })
        .where(eq(ticket.title, title));
    },
    openHuddleAsTeamLead: async (name: TeamLeadName = TEAM_LEAD) =>
      openHuddle(await pickMember(teamLeadNamed[name])),
    endHuddle,
    endHuddleWithCursorFromTheFuture: async () => {
      const scope = authorize(
        { permissions: [HUDDLES_RUN], scopeNodeId: nodeIdOf(ZONE) },
        HUDDLES_RUN,
      );
      assertExists(scope);
      const cursor = await encodeCursor(scope, {
        position: { updatedAt: now.add(days(365)).toString(), id: 1 },
      });
      return endHuddle({ caller: await pickMember(teamLead), cursor });
    },
    wasJustNow: (time: string) =>
      Temporal.Instant.compare(Temporal.Instant.from(time), now) >= 0 &&
      Temporal.Instant.compare(
          Temporal.Instant.from(time),
          Temporal.Now.instant(),
        ) <= 0,
    endHuddleWithCursor: async (cursor: unknown) =>
      endHuddle({ caller: await pickMember(teamLead), cursor }),
    readNewTicketsOfTheHuddle: async () => {
      const session = await pickMember(teamLead);
      const { body } = await askForHuddle(session);
      const { new: shown } = CurrentHuddle.parse(body);
      const read = await Promise.all(
        shown.map(async ({ id }) =>
          (await session.request(`/v2/tickets/${id}`)).json()
        ),
      );
      return { shown, read };
    },
    askForHuddleAsOperator: async () =>
      askForHuddle(
        await pickMember(
          await enrolMember(database, { role: "operator", node: LINE }),
        ),
      ),
    askForHuddleWithApiKey: async () =>
      askForHuddle(await connectClient({ scope: ZONE })),
    openHuddleAsTeamLeadOfAnotherZone: async () =>
      openHuddle(
        await pickMember(
          await enrolMember(database, {
            role: "team_lead",
            node: "Dairy > Site B",
          }),
        ),
      ),
    endHuddleAsOperator: async (cursor: string) =>
      endHuddle({
        caller: await pickMember(
          await enrolMember(database, { role: "operator", node: LINE }),
        ),
        cursor,
      }),
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
  return { system, reportTicketNowIn };
};

export const createSystemUnderTest = async () =>
  (await createSystemOn(await openTestDatabase())).system;

export const createConcurrentSystemUnderTest = async () => {
  const testDatabase = await openSharedTestDatabase();
  const { system, reportTicketNowIn } = await createSystemOn(testDatabase);
  return {
    ...system,
    reportTicketWithoutCommitting: async (title: string) => {
      const { database, commit } = await testDatabase.openTransaction();
      await reportTicketNowIn(database, title);
      return { commit };
    },
  };
};
