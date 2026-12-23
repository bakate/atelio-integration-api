import { and, eq, isNull, sql } from "drizzle-orm";
import { encodeBase64Url, encodeHex } from "@std/encoding";
import { z } from "zod";
import type { Database } from "./database.ts";
import { type API_KEY_PERMISSIONS, apiKey, node } from "./schema.ts";

export type ApiKeyPermission = (typeof API_KEY_PERMISSIONS)[number];

/** Never holds the key: the database keeps only its hash. */
export type ApiKey = Readonly<{
  id: number;
  integrationClient: string;
  permissions: ReadonlyArray<ApiKeyPermission>;
  scopeNodeId: number;
}>;

export type ApiKeyRequest = Omit<ApiKey, "id">;

/** The only time a key is in clear: the database keeps its hash. */
export type IssuedApiKey = Readonly<{ id: number; key: string }>;

// Recognisable, so that a secret scanner can spot a leaked key.
const KEY_PREFIX = "atelio_";
const KEY_BYTES = 32;

export const generateApiKey = (): string =>
  KEY_PREFIX +
  encodeBase64Url(crypto.getRandomValues(new Uint8Array(KEY_BYTES)));

// Base64url without padding: 4 characters for each 3 bytes, the last group shortened.
const KEY_LENGTH = Math.ceil((KEY_BYTES * 4) / 3);

export const ApiKeyText = z.string().regex(
  new RegExp(`^${KEY_PREFIX}[A-Za-z0-9_-]{${KEY_LENGTH}}$`),
  {
    error:
      `An API key of Atelio: ${KEY_PREFIX}, then ${KEY_LENGTH} characters of base64url.`,
  },
);

// A fast hash is enough: a key is 256 random bits, which nobody can guess, unlike a password.
const hashKey = async (key: string): Promise<string> =>
  encodeHex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)),
  );

const isActive = isNull(apiKey.revokedAt);

export const issueApiKey = (
  database: Database,
  request: ApiKeyRequest,
): Promise<IssuedApiKey | undefined> =>
  reissueApiKey(database, { ...request, key: generateApiKey() });

export const reissueApiKey = async (
  database: Database,
  { integrationClient, permissions, scopeNodeId, key }:
    & ApiKeyRequest
    & Readonly<{ key: z.infer<typeof ApiKeyText> }>,
): Promise<IssuedApiKey | undefined> => {
  // Django defers its foreign keys to the commit, too late to answer.
  const [scopeNode] = await database.select({ id: node.id }).from(node)
    .where(eq(node.id, scopeNodeId));
  if (!scopeNode) return undefined;

  const [issued] = await database.insert(apiKey).values({
    integrationClient,
    keyHash: await hashKey(key),
    permissions: [...permissions],
    scopeNodeId,
  }).returning({ id: apiKey.id });
  return { id: issued.id, key };
};

export const rotateApiKey = async (
  database: Database,
  id: number,
): Promise<IssuedApiKey | undefined> => {
  const key = generateApiKey();
  const [rotated] = await database.update(apiKey)
    .set({ keyHash: await hashKey(key) })
    .where(and(eq(apiKey.id, id), isActive))
    .returning({ id: apiKey.id });
  return rotated && { id: rotated.id, key };
};

export const revokeApiKey = async (
  database: Database,
  id: number,
): Promise<boolean> => {
  const revoked = await database.update(apiKey)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(apiKey.id, id), isActive))
    .returning({ id: apiKey.id });
  return revoked.length > 0;
};

export const authenticate = async (
  database: Database,
  key: string,
): Promise<ApiKey | undefined> => {
  const [found] = await database.select({
    id: apiKey.id,
    integrationClient: apiKey.integrationClient,
    permissions: apiKey.permissions,
    scopeNodeId: apiKey.scopeNodeId,
  }).from(apiKey)
    .where(
      and(eq(apiKey.keyHash, await hashKey(key)), isActive),
    );
  return found;
};
