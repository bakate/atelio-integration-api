import { assertExists } from "@std/assert";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ticket } from "../src/schema.ts";
import type { TicketCommand, TicketState } from "../src/ticket-commands.ts";
import { type Caller, createCallers } from "./callers.ts";
import {
  createSiteHierarchy,
  enrolMember,
  nodeIdOf,
  type NodeName,
} from "./site-hierarchy.ts";
import { openTestDatabase } from "./test-database.ts";

const ZONE = "Dairy > Site A > Packaging";
const LINE = "Dairy > Site A > Packaging > Line 1";

export type ReadTicket = Readonly<{ id: number; etag: string }>;

const COMMAND_REQUESTS = {
  "take on": { action: "take-on" },
  "resolve": { action: "resolve" },
  "verify, verified": {
    action: "effectiveness-verification",
    body: { outcome: "verified" },
  },
  "verify, refuted": {
    action: "effectiveness-verification",
    body: { outcome: "refuted" },
  },
} as const satisfies Record<
  TicketCommand,
  Readonly<{ action: string; body?: unknown }>
>;

const Answer = z.looseObject({
  state: z.enum(ticket.state.enumValues).optional(),
  owner_id: z.int().nullable().optional(),
  ticket: z.unknown().optional(),
});

const answerOf = async (response: Response) => ({
  status: response.status,
  etag: response.headers.get("ETag") ?? undefined,
  body: Answer.parse(await response.json()),
});

const FIRST_TICKET_ID = 100;

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;
  await createSiteHierarchy(database);
  const { pickMember, connectClient } = createCallers(database);
  let nextTicketId = FIRST_TICKET_ID;

  const read = async (caller: Caller, { id }: Readonly<{ id: number }>) =>
    answerOf(await caller.request(`/v2/tickets/${id}`));

  const carryOut = async (
    caller: Caller,
    { command, ticket: { id, etag }, ifMatch = etag, body }: Readonly<{
      command: TicketCommand;
      ticket: ReadTicket;
      ifMatch?: string | null;
      body?: unknown;
    }>,
  ) => {
    const request = COMMAND_REQUESTS[command];
    const headers = new Headers({ "Content-Type": "application/json" });
    if (ifMatch !== null) headers.set("If-Match", ifMatch);
    return answerOf(
      await caller.request(`/v2/tickets/${id}/${request.action}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body ?? ("body" in request ? request.body : {})),
      }),
    );
  };

  const actingAs = (caller: Caller) => ({
    read: (readTicket: ReadTicket) => read(caller, readTicket),
    carryOut: (command: TicketCommand, readTicket: ReadTicket) =>
      carryOut(caller, { command, ticket: readTicket }),
    carryOutWithoutVersion: (command: TicketCommand, readTicket: ReadTicket) =>
      carryOut(caller, { command, ticket: readTicket, ifMatch: null }),
    carryOutWithVersion: (
      command: TicketCommand,
      readTicket: ReadTicket,
      ifMatch: string,
    ) => carryOut(caller, { command, ticket: readTicket, ifMatch }),
    verifyWithBody: (readTicket: ReadTicket, body: unknown) =>
      carryOut(caller, {
        command: "verify, verified",
        ticket: readTicket,
        body,
      }),
  });

  const teamLeadMember = await enrolMember(database, {
    role: "team_lead",
    node: ZONE,
  });
  const teamLeadSession = await pickMember(teamLeadMember);
  const colleagueSession = await pickMember(
    await enrolMember(database, { role: "team_lead", node: ZONE }),
  );

  const recordTicket = async (
    { state, on }: Readonly<{ state: TicketState; on: NodeName }>,
  ): Promise<number> => {
    const id = nextTicketId++;
    await database.insert(ticket).values({
      id,
      nodeId: nodeIdOf(on),
      category: "safety",
      title: "Guard rail missing",
      state,
      reportedAt: "2026-09-01T08:00:00Z",
      updatedAt: "2026-09-01T08:00:00Z",
    });
    return id;
  };

  return {
    teamLead: { id: teamLeadMember.id, ...actingAs(teamLeadSession) },
    colleague: actingAs(colleagueSession),
    operator: async () =>
      actingAs(
        await pickMember(
          await enrolMember(database, { role: "operator", node: LINE }),
        ),
      ),
    integrationClient: async () =>
      actingAs(await connectClient({ scope: ZONE })),
    givenTicketRead: async (state: TicketState): Promise<ReadTicket> => {
      const id = await recordTicket({ state, on: LINE });
      const { etag } = await read(teamLeadSession, { id });
      assertExists(etag);
      return { id, etag };
    },
    givenTicketOutsideTheZone: async (
      state: TicketState,
    ): Promise<ReadTicket> => {
      const id = await recordTicket({ state, on: "Dairy > Site B" });
      return { id, etag: '"2026-09-01T08:00:00Z"' };
    },
    givenDeletedSinceRead: async ({ id }: ReadTicket): Promise<void> => {
      await database.delete(ticket).where(eq(ticket.id, id));
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
