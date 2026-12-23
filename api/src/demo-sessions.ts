import { decodeBase64Url, encodeBase64Url } from "@std/encoding";
import { z } from "zod";
import type { Database } from "./database.ts";
import { findMember, type Member } from "./members.ts";
import { InstantText } from "./time.ts";

export const DEMO_SESSION_DURATION = Temporal.Duration.from({ hours: 8 });

// Long enough for HMAC-SHA256, whose key should be at least as long as its 32-byte output.
const DemoSessionSecret = z.string().min(32, {
  error: "DEMO_SESSION_SECRET must be at least 32 characters.",
}).optional();

// Security: without a configured secret, a random one per process, never a default anyone could
// read here to forge a session. Restarting then ends every session, which ADR 0014 accepts.
const readSecret = (): Uint8Array<ArrayBuffer> => {
  const configured = DemoSessionSecret.parse(
    Deno.env.get("DEMO_SESSION_SECRET"),
  );
  return configured
    ? new TextEncoder().encode(configured)
    : crypto.getRandomValues(new Uint8Array(32));
};

const signingKey = await crypto.subtle.importKey(
  "raw",
  readSecret(),
  { name: "HMAC", hash: "SHA-256" },
  false,
  ["sign", "verify"],
);

export const DemoSessionRequest = z.object({ member_id: z.int().positive() });

const Content = z.tuple([z.int().positive(), InstantText]);

const sign = async (content: string): Promise<string> =>
  encodeBase64Url(
    await crypto.subtle.sign(
      "HMAC",
      signingKey,
      new TextEncoder().encode(content),
    ),
  );

const isSignedByUs = (content: string, signature: string): Promise<boolean> => {
  try {
    return crypto.subtle.verify(
      "HMAC",
      signingKey,
      decodeBase64Url(signature),
      new TextEncoder().encode(content),
    );
  } catch {
    return Promise.resolve(false);
  }
};

const parseContent = (content: string) => {
  try {
    const text = new TextDecoder().decode(decodeBase64Url(content));
    return Content.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
};

export type IssuedDemoSession =
  | Readonly<{ outcome: "issued"; token: string; expiresAt: Temporal.Instant }>
  | Readonly<{ outcome: "unknown member" }>;

export const issueDemoSession = async (
  database: Database,
  { memberId, now }: Readonly<{ memberId: number; now: Temporal.Instant }>,
): Promise<IssuedDemoSession> => {
  if (!await findMember(database, memberId)) {
    return { outcome: "unknown member" };
  }
  const expiresAt = now.add(DEMO_SESSION_DURATION);
  const content = encodeBase64Url(
    JSON.stringify([memberId, expiresAt.toString()]),
  );
  return {
    outcome: "issued",
    token: `${content}.${await sign(content)}`,
    expiresAt,
  };
};

export type DemoSessionAuthentication =
  | Readonly<{ outcome: "authenticated"; member: Member }>
  | Readonly<{ outcome: "malformed" | "expired" | "of an unknown member" }>;

export const authenticateDemoSession = async (
  database: Database,
  { token, now }: Readonly<{ token: string; now: Temporal.Instant }>,
): Promise<DemoSessionAuthentication> => {
  const [content, signature, ...rest] = token.split(".");
  if (
    rest.length > 0 || signature === undefined ||
    !await isSignedByUs(content, signature)
  ) {
    return { outcome: "malformed" };
  }
  const parsed = parseContent(content);
  if (!parsed) return { outcome: "malformed" };

  const [memberId, expiresAt] = parsed;
  if (Temporal.Instant.compare(now, expiresAt) >= 0) {
    return { outcome: "expired" };
  }
  const member = await findMember(database, memberId);
  return member
    ? { outcome: "authenticated", member }
    : { outcome: "of an unknown member" };
};
