import { assert, assertExists } from "@std/assert";
import { z } from "zod";
import { type ApiKeyPermission, issueApiKey } from "../src/api-keys.ts";
import { createApp } from "../src/app.ts";
import type { Database } from "../src/database.ts";
import type { Settings } from "../src/settings.ts";
import { TEST_SETTINGS } from "./settings.ts";
import {
  type EnrolledMember,
  nodeIdOf,
  type NodeName,
} from "./site-hierarchy.ts";

/** Calls the entry point with one credential, or none. */
export type Caller = Readonly<{
  request: (path: string, init?: RequestInit) => Promise<Response>;
}>;

export type ConnectedClient = Caller & Readonly<{ id: number; key: string }>;

export type PickedMember =
  & Caller
  & Readonly<{ token: string; expiresAt: Temporal.Instant }>;

const OpenedDemoSession = z.object({
  token: z.string(),
  expires_at: z.string(),
});

/**
 * The entry point as its callers reach it: an integration client with its API key, a member with
 * the demo session a visitor opened, anyone without a credential, or a credential written by hand.
 */
export const createCallers = (
  database: Database,
  settings: Settings = TEST_SETTINGS,
) => {
  const app = createApp(database, settings);

  const withCredential = (authorization?: string): Caller => ({
    request: async (path, init = {}) => {
      const headers = new Headers(init.headers);
      if (authorization) headers.set("Authorization", authorization);
      return await app.request(path, { ...init, headers });
    },
  });

  return {
    anyone: withCredential(),
    withCredential,
    connectClient: async (
      { scope, integrationClient = "BI", permissions = ["tickets:read"] }:
        Readonly<{
          scope: NodeName;
          integrationClient?: string;
          permissions?: ReadonlyArray<ApiKeyPermission>;
        }>,
    ): Promise<ConnectedClient> => {
      const issued = await issueApiKey(database, {
        integrationClient,
        permissions,
        scopeNodeId: nodeIdOf(scope),
      });
      assertExists(issued);
      return { ...issued, ...withCredential(`Bearer ${issued.key}`) };
    },
    pickMember: async ({ id }: EnrolledMember): Promise<PickedMember> => {
      const response = await app.request("/v2/demo-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member_id: id }),
      });
      assert(response.status === 201, await response.clone().text());
      const { token, expires_at } = OpenedDemoSession.parse(
        await response.json(),
      );
      return {
        token,
        expiresAt: Temporal.Instant.from(expires_at),
        ...withCredential(`Member ${token}`),
      };
    },
  };
};
