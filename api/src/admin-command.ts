import { parseArgs } from "node:util";
import { z } from "zod";
import {
  issueApiKey,
  type IssuedApiKey,
  revokeApiKey,
  rotateApiKey,
} from "./api-keys.ts";
import type { Database } from "./database.ts";
import { PERMISSIONS } from "./schema.ts";

const USAGE = `Usage:
  deno task keys issue --client <name> --scope <node id> --permission <permission>...
  deno task keys rotate <key id>
  deno task keys revoke <key id>

Permissions: ${PERMISSIONS.join(", ")}`;

const Id = z.coerce.number().int().positive();

const IssueOptions = z.object({
  client: z.string().trim().min(1),
  scope: Id,
  permission: z.array(z.enum(PERMISSIONS)).min(1),
});

const KeyId = z.tuple([Id]);

export type Outcome = Readonly<{ succeeded: boolean; message: string }>;

type Action = (
  database: Database,
  args: Array<string>,
) => Promise<Outcome>;

const succeed = (message: string): Outcome => ({ succeeded: true, message });
const fail = (message: string): Outcome => ({ succeeded: false, message });

const showOnce = ({ id, key }: IssuedApiKey): Outcome =>
  succeed(`API key ${id}, shown only once:\n${key}`);

const issue: Action = async (database, args) => {
  const { values } = parseArgs({
    args,
    options: {
      client: { type: "string" },
      scope: { type: "string" },
      permission: { type: "string", multiple: true },
    },
  });
  const { client, scope, permission } = IssueOptions.parse(values);
  const issued = await issueApiKey(database, {
    integrationClient: client,
    permissions: permission,
    scopeNodeId: scope,
  });
  return issued ? showOnce(issued) : fail(`No node has the id ${scope}.`);
};

const rotate: Action = async (database, args) => {
  const [id] = KeyId.parse(args);
  const rotated = await rotateApiKey(database, id);
  return rotated ? showOnce(rotated) : fail(`No active API key ${id}.`);
};

const revoke: Action = async (database, args) => {
  const [id] = KeyId.parse(args);
  return await revokeApiKey(database, id)
    ? succeed(`API key ${id} revoked.`)
    : fail(`No active API key ${id}.`);
};

const ACTIONS = new Map([["issue", issue], ["rotate", rotate], [
  "revoke",
  revoke,
]]);

/** Whether the arguments are at fault, rather than the database. */
const isUsageError = (error: unknown): error is Error =>
  error instanceof z.ZodError ||
  (error instanceof TypeError && "code" in error &&
    String(error.code).startsWith("ERR_PARSE_ARGS"));

/** Issues, rotates or revokes an API key, and tells the admin what came of it. */
export const runAdminCommand = async (
  database: Database,
  [name = "", ...args]: ReadonlyArray<string>,
): Promise<Outcome> => {
  const action = ACTIONS.get(name);
  if (!action) return fail(USAGE);
  try {
    return await action(database, args);
  } catch (error) {
    if (!isUsageError(error)) throw error;
    const reason = error instanceof z.ZodError
      ? z.prettifyError(error)
      : error.message;
    return fail(`${reason}\n\n${USAGE}`);
  }
};
