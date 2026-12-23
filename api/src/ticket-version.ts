import type { Ticket, Tombstone } from "./tickets.ts";

/** A strong entity tag (RFC 9110): the quoted update time, which moves on every change (ADR 0018). */
export const versionTag = (change: Ticket | Tombstone): string =>
  `"${"deleted_at" in change ? change.deleted_at : change.updated_at}"`;
