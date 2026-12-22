import { decodeBase64Url, encodeBase64Url, encodeHex } from "@std/encoding";
import { z } from "zod";
import type { Scope } from "./scope.ts";
import { InstantText, isoTime } from "./time.ts";

/**
 * How far a sync has read: every change up to this update time and, at that very time, up to this
 * ticket id. The time can be written as PostgreSQL does or in ISO 8601: the cursor holds the latter.
 */
export type Position = Readonly<{ updatedAt: string; id: number }>;

// Enough to notice an edited or truncated cursor. It is not a signature: see ADR 0005.
const CHECKSUM_LENGTH = 16;

// The start of the sync comes last and is optional, so the cursors issued without one still read.
const Content = z.tuple([
  z.int(),
  InstantText,
  z.int(),
  InstantText.transform((text) => Temporal.Instant.from(text)).optional(),
]);

export type CursorContent = Readonly<{
  position: Position;
  syncStartedAt?: Temporal.Instant;
}>;

const checksum = async (content: string): Promise<string> =>
  encodeHex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content)),
  ).slice(0, CHECKSUM_LENGTH);

/** Writes a position as the opaque text a client sends back, tied to the scope it was read in. */
export const encodeCursor = async (
  { nodeId }: Scope,
  { position: { updatedAt, id }, syncStartedAt }: CursorContent,
): Promise<string> => {
  const content = encodeBase64Url(
    JSON.stringify([
      nodeId,
      isoTime(updatedAt),
      id,
      ...(syncStartedAt ? [syncStartedAt.toString()] : []),
    ]),
  );
  return `${content}.${await checksum(content)}`;
};

export type DecodedCursor =
  | Readonly<{ outcome: "read" } & CursorContent>
  | Readonly<{ outcome: "malformed" | "from another scope" }>;

const parseContent = (content: string) => {
  try {
    const text = new TextDecoder().decode(decodeBase64Url(content));
    return Content.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
};

export const decodeCursor = async (
  scope: Scope,
  cursor: string,
): Promise<DecodedCursor> => {
  const [content, sum, ...rest] = cursor.split(".");
  if (rest.length > 0 || sum !== await checksum(content)) {
    return { outcome: "malformed" };
  }
  const parsed = parseContent(content);
  if (!parsed) return { outcome: "malformed" };

  const [nodeId, updatedAt, id, syncStartedAt] = parsed;
  return nodeId === scope.nodeId
    ? { outcome: "read", position: { updatedAt, id }, syncStartedAt }
    : { outcome: "from another scope" };
};
