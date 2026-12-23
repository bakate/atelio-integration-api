import {
  type AnyPgColumn,
  bigint,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

// The tables belong to the legacy migrations (ADR 0007): this maps the columns v2 uses, and never
// creates or changes them.

// Strings, which Temporal reads whole. A Date would drop the microseconds PostgreSQL keeps, and with
// them the exact order of ticket versions.
const time = (column: string) =>
  timestamp(column, { withTimezone: true, mode: "string" });

export const node = pgTable("node", {
  id: bigint({ mode: "number" }).primaryKey(),
  parentId: bigint("parent_id", { mode: "number" }).references(
    (): AnyPgColumn => node.id,
  ),
  level: text({ enum: ["organisation", "division", "site", "zone", "line"] })
    .notNull(),
  name: text().notNull(),
  path: text().notNull(),
});

/** In SQCDP order, the order a huddle reviews them in. */
export const CATEGORIES = [
  "safety",
  "quality",
  "cost",
  "delivery",
  "people",
] as const;

export const ticket = pgTable("ticket", {
  id: bigint({ mode: "number" }).primaryKey(),
  nodeId: bigint("node_id", { mode: "number" }).notNull().references(() =>
    node.id
  ),
  category: text({ enum: CATEGORIES }).notNull(),
  title: text().notNull(),
  description: text().notNull().default(""),
  state: text({ enum: ["reported", "taken_on", "resolved", "closed"] })
    .notNull(),
  // Left to PostgreSQL's defaults and triggers (ADR 0007).
  reportedAt: time("reported_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
  deletedAt: time("deleted_at"),
  ownerId: bigint("owner_id", { mode: "number" }).references(
    (): AnyPgColumn => member.id,
  ),
});

export const PERMISSIONS = [
  "tickets:read",
  "tickets:report",
  "tickets:take-on",
  "tickets:resolve",
  "tickets:verify",
  "huddles:run",
] as const;

// The database refuses any other: milestone 2 gives a key none of the members' permissions (#34).
export const API_KEY_PERMISSIONS = ["tickets:read"] as const;

export const ROLES = ["operator", "team_lead"] as const;

export const member = pgTable("member", {
  id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  nodeId: bigint("node_id", { mode: "number" }).notNull().references(() =>
    node.id
  ),
  name: text().notNull(),
  role: text({ enum: ROLES }).notNull(),
});

export const huddle = pgTable("huddle", {
  id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  nodeId: bigint("node_id", { mode: "number" }).notNull().references(() =>
    node.id
  ),
  ranById: bigint("ran_by_id", { mode: "number" }).notNull().references(() =>
    member.id
  ),
  endedAt: time("ended_at").notNull(),
  cursorUpdatedAt: time("cursor_updated_at").notNull(),
  cursorTicketId: bigint("cursor_ticket_id", { mode: "number" }).notNull(),
});

export const reportIdempotencyKey = pgTable("report_idempotency_key", {
  key: uuid().primaryKey(),
  reportHash: text("report_hash").notNull(),
  ticketId: bigint("ticket_id", { mode: "number" }).notNull().references(() =>
    ticket.id
  ),
  receivedAt: time("received_at").notNull().defaultNow(),
});

export const apiKey = pgTable("api_key", {
  id: bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity(),
  integrationClient: text("integration_client").notNull(),
  keyHash: text("key_hash").notNull(),
  permissions: text({ enum: API_KEY_PERMISSIONS }).array().notNull(),
  scopeNodeId: bigint("scope_node_id", { mode: "number" }).notNull().references(
    () => node.id,
  ),
  issuedAt: time("issued_at").notNull().defaultNow(),
  revokedAt: time("revoked_at"),
});
