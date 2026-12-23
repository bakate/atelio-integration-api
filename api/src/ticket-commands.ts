import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "./database.ts";
import type { Member } from "./members.ts";
import { ticket } from "./schema.ts";
import { isInScope, type Scope } from "./scope.ts";
import {
  presentChange,
  presentTicket,
  type Ticket,
  type Tombstone,
} from "./tickets.ts";
import { versionTag } from "./ticket-version.ts";

export type TicketState = Ticket["state"];

export const VERIFICATION_OUTCOMES = ["verified", "refuted"] as const;

export type TicketCommand =
  | "take on"
  | "resolve"
  | "verify, verified"
  | "verify, refuted";

// A ticket's life (ADR 0012): from a state, by a command, to the next state.
const TRANSITIONS: Readonly<
  Record<TicketState, Readonly<Partial<Record<TicketCommand, TicketState>>>>
> = {
  reported: { "take on": "taken_on" },
  taken_on: { "resolve": "resolved" },
  resolved: { "verify, verified": "closed", "verify, refuted": "taken_on" },
  closed: {},
};

type Change = Readonly<{ state: TicketState; ownerId?: number }>;

type Decision =
  | Readonly<{ outcome: "change"; change: Change }>
  | Readonly<{ outcome: "not allowed" }>;

const decide = (
  { ticket: { state }, command, member }: Readonly<
    { ticket: Ticket; command: TicketCommand; member: Member }
  >,
): Decision => {
  const next = TRANSITIONS[state][command];
  if (next === undefined) return { outcome: "not allowed" };
  return {
    outcome: "change",
    change: command === "take on"
      ? { state: next, ownerId: member.id }
      : { state: next },
  };
};

type CommandOutcomes = {
  "applied": Readonly<{ ticket: Ticket }>;
  "not allowed": Readonly<{ state: TicketState; command: TicketCommand }>;
  "changed since": Readonly<{ ticket: Ticket }>;
  "deleted": Readonly<{ tombstone: Tombstone }>;
  "not found": Readonly<Record<never, never>>;
};

export type CommandOutcomeName = keyof CommandOutcomes;

export type CommandOutcomeOf<Name extends CommandOutcomeName> =
  & Readonly<{ outcome: Name }>
  & CommandOutcomes[Name];

export type CommandOutcome = {
  [Name in CommandOutcomeName]: CommandOutcomeOf<Name>;
}[CommandOutcomeName];

type Recognised =
  | Exclude<CommandOutcome, { outcome: "applied" | "not allowed" }>
  | Readonly<{ outcome: "current"; ticket: Ticket; storedVersion: string }>;

const readInScope = async (
  database: Database,
  { scope, id }: Readonly<{ scope: Scope; id: number }>,
) => {
  const [row] = await database.select().from(ticket)
    .where(and(eq(ticket.id, id), isInScope(scope)));
  return row;
};

const recognise = (
  row: typeof ticket.$inferSelect | undefined,
  ifMatch: string,
): Recognised => {
  if (row === undefined) return { outcome: "not found" };
  const change = presentChange(row);
  if ("deleted_at" in change) return { outcome: "deleted", tombstone: change };
  return versionTag(change) === ifMatch
    ? { outcome: "current", ticket: change, storedVersion: row.updatedAt }
    : { outcome: "changed since", ticket: change };
};

export const carryOutCommand = async (
  database: Database,
  { scope, member, id, ifMatch, command }: Readonly<{
    scope: Scope;
    member: Member;
    id: number;
    ifMatch: string;
    command: TicketCommand;
  }>,
): Promise<CommandOutcome> => {
  const read = recognise(await readInScope(database, { scope, id }), ifMatch);
  if (read.outcome !== "current") return read;

  const decision = decide({ ticket: read.ticket, command, member });
  if (decision.outcome === "not allowed") {
    return { outcome: "not allowed", state: read.ticket.state, command };
  }

  // The version is a condition of the write, so a change committed since the read is never overwritten.
  const [written] = await database.update(ticket).set(decision.change).where(
    and(
      eq(ticket.id, id),
      isInScope(scope),
      isNull(ticket.deletedAt),
      eq(ticket.updatedAt, read.storedVersion),
    ),
  ).returning();
  if (written) return { outcome: "applied", ticket: presentTicket(written) };

  const reread = recognise(await readInScope(database, { scope, id }), ifMatch);
  if (reread.outcome === "current") {
    throw new Error(`Ticket ${id} refused a write in the version it holds.`);
  }
  return reread;
};
