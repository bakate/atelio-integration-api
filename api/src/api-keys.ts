import { and, eq, isNull, sql } from "drizzle-orm";
import { encodeBase64Url, encodeHex } from "@std/encoding";
import type { Database } from "./database.ts";
import { apiKey, node, type PERMISSIONS } from "./schema.ts";
import type { Scope } from "./scope.ts";

export type Permission = (typeof PERMISSIONS)[number];

/** Never holds the key: the database keeps only its hash. */
export type ApiKey = Readonly<{
  id: number;
  integrationClient: string;
  permissions: ReadonlyArray<Permission>;
  scopeNodeId: number;
}>;

export type ApiKeyRequest = Omit<ApiKey, "id">;

/** The only time a key is in clear: the database keeps its hash. */
export type IssuedApiKey = Readonly<{ id: number; key: string }>;

// Recognisable, so that a secret scanner can spot a leaked key.
const KEY_PREFIX = "atelio_";
const KEY_BYTES = 32;

const generateKey = (): string =>
  KEY_PREFIX +
  encodeBase64Url(crypto.getRandomValues(new Uint8Array(KEY_BYTES)));

// A fast hash is enough: a key is 256 random bits, which nobody can guess, unlike a password.
const hashKey = async (key: string): Promise<string> =>
  encodeHex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)),
  );

const isActive = isNull(apiKey.revokedAt);

export const issueApiKey = async (
  database: Database,
  { integrationClient, permissions, scopeNodeId }: ApiKeyRequest,
): Promise<IssuedApiKey | undefined> => {
  // Django defers its foreign keys to the commit, too late to answer.
  const [scopeNode] = await database.select({ id: node.id }).from(node)
    .where(eq(node.id, scopeNodeId));
  if (!scopeNode) return undefined;

  const key = generateKey();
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
  const key = generateKey();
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

export const authorize = (
  { permissions, scopeNodeId }: ApiKey,
  permission: Permission,
): Scope | undefined =>
  permissions.includes(permission)
    ? { nodeId: scopeNodeId } as Scope
    : undefined;
