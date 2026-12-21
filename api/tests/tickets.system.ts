import { assert, assertExists } from "@std/assert";
import { type Outcome, runAdminCommand } from "../src/admin-command.ts";
import { issueApiKey, type IssuedApiKey } from "../src/api-keys.ts";
import { createApp } from "../src/app.ts";
import { apiKey } from "../src/schema.ts";
import {
  createSiteHierarchy,
  nodeIdOf,
  type NodeName,
  nodeNameOf,
} from "./site-hierarchy.ts";
import { openTestDatabase } from "./test-database.ts";
import { V1_DOWN } from "./v1-service.ts";

/** Reads the key off what the command shows, as an admin does. */
const readShownKey = ({ succeeded, message }: Outcome): IssuedApiKey => {
  assert(succeeded, message);
  const [, id, key] = message.match(/^API key (\d+), .*\n(\S+)$/) ?? [];
  assertExists(key, message);
  return { id: Number(id), key };
};

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;
  const tickets = await createSiteHierarchy(database);
  const app = createApp(database, V1_DOWN);

  const requestKey = (
    scope: NodeName | "Unknown",
    permission = "tickets:read",
  ): Promise<Outcome> =>
    runAdminCommand(database, [
      "issue",
      ...["--client", "BI"],
      ...["--scope", String(nodeIdOf(scope))],
      ...["--permission", permission],
    ]);

  const requestRotation = ({ id }: IssuedApiKey): Promise<Outcome> =>
    runAdminCommand(database, ["rotate", String(id)]);

  return {
    ...tickets,
    requestKey,
    issueKey: async (
      { scope }: Readonly<{ scope: NodeName }>,
    ): Promise<IssuedApiKey> => readShownKey(await requestKey(scope)),
    /** Not through the admin command, which refuses a key that could do nothing. */
    issueKeyWithoutPermission: async (
      scope: NodeName,
    ): Promise<IssuedApiKey> => {
      const issued = await issueApiKey(database, {
        integrationClient: "BI",
        permissions: [],
        scopeNodeId: nodeIdOf(scope),
      });
      assertExists(issued);
      return issued;
    },
    requestRotation,
    rotateKey: async (replaced: IssuedApiKey): Promise<IssuedApiKey> =>
      readShownKey(await requestRotation(replaced)),
    revokeKey: async ({ id }: IssuedApiKey): Promise<void> => {
      const { succeeded, message } = await runAdminCommand(database, [
        "revoke",
        String(id),
      ]);
      assert(succeeded, message);
    },
    findKeysStoredInClear: async (
      keys: ReadonlyArray<IssuedApiKey>,
    ): Promise<ReadonlyArray<IssuedApiKey>> => {
      const stored = JSON.stringify(await database.select().from(apiKey));
      return keys.filter(({ key }) => stored.includes(key));
    },
    /** Lists tickets, and tells each by the node it is on. */
    listTickets: async (credential?: Readonly<{ key: string }>) => {
      const response = await app.request("/v2/tickets", {
        headers: credential
          ? { Authorization: `Bearer ${credential.key}` }
          : {},
      });
      const body = await response.json();
      const listed: ReadonlyArray<{ node_id: number }> = body.data ?? [];
      const nodesInOrder = listed.map(({ node_id }) => nodeNameOf(node_id));
      return {
        status: response.status,
        body,
        nodesInOrder,
        nodes: nodesInOrder.toSorted(),
      };
    },
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
