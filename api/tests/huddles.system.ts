import { assertEquals } from "@std/assert";
import { z } from "zod";
import { huddle, ticket } from "../src/schema.ts";
import { type Caller, createCallers } from "./callers.ts";
import {
  createSiteHierarchy,
  enrolMember,
  nodeIdOf,
  type NodeName,
} from "./site-hierarchy.ts";
import { openTestDatabase } from "./test-database.ts";

export const ZONE = "Dairy > Site A > Packaging";
export const LINE = "Dairy > Site A > Packaging > Line 1";

type Category = (typeof ticket.category.enumValues)[number];

type Ago = Temporal.Duration;

export const hours = (count: number): Ago =>
  Temporal.Duration.from({ hours: count });
export const days = (count: number): Ago => hours(count * 24);

const Titled = z.looseObject({ id: z.int(), title: z.string() });
const CurrentHuddle = z.object({
  new: z.array(Titled),
  stalled: z.array(Titled),
  verification_due: z.array(Titled),
  deleted: z.array(Titled),
  other_count: z.int(),
});

const FIRST_TICKET_ID = 100;

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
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

  const askForHuddle = async (caller: Caller) => {
    const response = await caller.request("/v2/huddles/current");
    return { status: response.status, body: await response.json() };
  };

  const openHuddle = async (caller: Caller) => {
    const { status, body } = await askForHuddle(caller);
    assertEquals(status, 200, JSON.stringify(body));
    const groups = CurrentHuddle.parse(body);
    const titlesOf = (group: ReadonlyArray<{ title: string }>) =>
      group.map(({ title }) => title);
    return {
      status,
      newTickets: groups.new,
      new: titlesOf(groups.new),
      stalled: titlesOf(groups.stalled),
      verificationDue: titlesOf(groups.verification_due),
      deleted: titlesOf(groups.deleted),
      otherCount: groups.other_count,
    };
  };

  const teamLead = await enrolMember(database, {
    role: "team_lead",
    node: ZONE,
  });

  return {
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
    openHuddleAsTeamLead: async () => openHuddle(await pickMember(teamLead)),
    readNewTicketsOfTheHuddle: async () => {
      const session = await pickMember(teamLead);
      const { newTickets } = await openHuddle(session);
      const read = await Promise.all(
        newTickets.map(async ({ id }) =>
          (await session.request(`/v2/tickets/${id}`)).json()
        ),
      );
      return { shown: newTickets, read };
    },
    askForHuddleAsOperator: async () =>
      askForHuddle(
        await pickMember(
          await enrolMember(database, { role: "operator", node: LINE }),
        ),
      ),
    askForHuddleWithApiKey: async () =>
      askForHuddle(await connectClient({ scope: ZONE })),
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
