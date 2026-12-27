import { assertEquals } from "@std/assert";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { huddle, reportIdempotencyKey, ticket } from "../src/schema.ts";
import { type Caller, createCallers } from "./callers.ts";
import {
  createSiteHierarchy,
  enrolMember,
  nodeIdOf,
  type NodeName,
  nodeNameOf,
} from "./site-hierarchy.ts";
import {
  openSharedTestDatabase,
  openTestDatabase,
  type TestDatabase,
} from "./test-database.ts";

export const ZONE = "Dairy > Site A > Packaging";
export const LINE = "Dairy > Site A > Packaging > Line 1";
export const OTHER_LINE = "Dairy > Site A > Packaging > Line 2";

type Category = (typeof ticket.category.enumValues)[number];

export type Report = Readonly<{
  node: NodeName | "Unknown";
  category: Category | "maintenance";
  title: string;
  description?: string;
}>;

export const A_REPORT: Report = {
  node: LINE,
  category: "safety",
  title: "Guard rail missing",
  description: "Beside the palletiser, since the night shift.",
};

/** The report as a member sends it, with the key of its draft. */
export type Sent = Partial<Report> & Readonly<{ key?: string }>;

const Change = z.looseObject({ id: z.int(), title: z.string().optional() });
const SyncPage = z.object({
  data: z.array(Change),
  next_cursor: z.string(),
  has_more: z.boolean(),
});
// A ticket, a tombstone or a problem: each scenario reads the fields it expects.
const ReportAnswer = z.looseObject({
  id: z.int().optional(),
  node_id: z.int().optional(),
  category: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  state: z.string().optional(),
  deleted_at: z.string().optional(),
});
const Lines = z.object({
  data: z.array(z.object({ node_id: z.int(), name: z.string() })),
});
const CurrentHuddle = z.looseObject({ new: z.array(Change) });

const requestBody = ({ node, category, title, description }: Report) => ({
  node_id: nodeIdOf(node),
  category,
  title,
  ...(description === undefined ? {} : { description }),
});

const createSystemOn = async (testDatabase: TestDatabase) => {
  const { database } = testDatabase;
  await createSiteHierarchy(database);
  const { anyone, connectClient, pickMember } = createCallers(database);
  const operator = await enrolMember(database, {
    role: "operator",
    node: LINE,
  });
  const teamLead = await enrolMember(database, {
    role: "team_lead",
    node: ZONE,
  });

  const send = async (
    caller: Caller,
    { key = crypto.randomUUID(), idempotencyKey = key, ...report }:
      & Sent
      & Readonly<{ idempotencyKey?: string | null }> = {},
  ) => {
    const headers = new Headers({ "Content-Type": "application/json" });
    if (idempotencyKey !== null) {
      headers.set("Idempotency-Key", idempotencyKey);
    }
    const response = await caller.request("/v2/tickets", {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody({ ...A_REPORT, ...report })),
    });
    return {
      status: response.status,
      body: ReportAnswer.parse(await response.json()),
      key,
    };
  };

  const syncPage = async (caller: Caller, cursor?: string) => {
    const response = await caller.request(
      `/v2/tickets?${new URLSearchParams(cursor ? { cursor } : {})}`,
    );
    assertEquals(response.status, 200);
    return SyncPage.parse(await response.json());
  };

  const syncToTheEnd = async (caller: Caller, from?: string) => {
    const titles: Array<string> = [];
    let cursor = from;
    let hasMore = true;
    while (hasMore) {
      const page = await syncPage(caller, cursor);
      titles.push(...page.data.flatMap(({ title }) => title ?? []));
      cursor = page.next_cursor;
      hasMore = page.has_more;
    }
    return { titles, cursor };
  };

  const listLines = async (caller: Caller) => {
    const response = await caller.request("/v2/lines");
    const { data } = Lines.parse(await response.json());
    return data.map(({ node_id }) => nodeNameOf(node_id));
  };

  return {
    reportAsOperator: async (sent?: Sent) =>
      send(await pickMember(operator), sent),
    reportAsTeamLead: async (sent?: Sent) =>
      send(await pickMember(teamLead), sent),
    reportWithIdempotencyKey: async (idempotencyKey?: string) =>
      send(await pickMember(operator), {
        idempotencyKey: idempotencyKey ?? null,
      }),
    reportWithApiKey: async () => send(await connectClient({ scope: ZONE })),
    reportWithoutCredential: () => send(anyone),
    givenReportSentAgo: async (
      key: string,
      ago: Temporal.Duration,
    ): Promise<void> => {
      await database.update(reportIdempotencyKey)
        .set({ receivedAt: Temporal.Now.instant().subtract(ago).toString() })
        .where(eq(reportIdempotencyKey.key, key));
    },
    givenTicketDeleted: async (id: number | undefined): Promise<void> => {
      await database.delete(ticket).where(eq(ticket.id, id ?? 0));
    },
    givenIntegrationClientSyncedToTheEnd: async () => {
      const client = await connectClient({ scope: "Organisation" });
      const { cursor } = await syncToTheEnd(client);
      return {
        continueSync: async () => (await syncToTheEnd(client, cursor)).titles,
      };
    },
    syncEveryTicket: async () =>
      (await syncToTheEnd(await connectClient({ scope: "Organisation" })))
        .titles,
    givenLastHuddleEnded: async (ago: Temporal.Duration): Promise<void> => {
      const endedAt = Temporal.Now.instant().subtract(ago).toString();
      await database.insert(huddle).values({
        nodeId: nodeIdOf(ZONE),
        ranById: teamLead.id,
        endedAt,
        cursorUpdatedAt: endedAt,
        cursorTicketId: 0,
      });
    },
    openHuddleAsTeamLead: async () => {
      const response = await (await pickMember(teamLead)).request(
        "/v2/huddles/current",
      );
      return CurrentHuddle.parse(await response.json()).new.map(({ title }) =>
        title
      );
    },
    listLinesAsOperator: async () => listLines(await pickMember(operator)),
    listLinesAsTeamLead: async () => listLines(await pickMember(teamLead)),
    listLinesWithApiKey: async () =>
      (await (await connectClient({ scope: ZONE })).request("/v2/lines"))
        .status,
    doubleTapAsOperator: async () => {
      const session = await pickMember(operator);
      const key = crypto.randomUUID();
      const answers = await Promise.all([
        send(session, { key }),
        send(session, { key }),
      ]);
      return answers.map(({ status }) => status).toSorted();
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};

export const createSystemUnderTest = async () =>
  createSystemOn(await openTestDatabase());

// Committed rows, so that two reports sent at once run in two transactions, as on the shop floor.
export const createConcurrentSystemUnderTest = async () =>
  createSystemOn(await openSharedTestDatabase());
