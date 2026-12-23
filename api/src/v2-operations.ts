import { HUDDLE_OPERATIONS } from "./huddle-operations.ts";
import { MEMBER_OPERATIONS } from "./member-operations.ts";
import type { Operation } from "./operation.ts";
import { TICKET_COMMAND_OPERATIONS } from "./ticket-command-operations.ts";
import { REPORT_OPERATIONS } from "./report-operations.ts";
import { TICKET_OPERATIONS } from "./ticket-operations.ts";

/** Every operation of v2: the router serves them, and the reference describes them. */
export const V2_OPERATIONS: ReadonlyArray<Operation> = [
  ...MEMBER_OPERATIONS,
  ...TICKET_OPERATIONS,
  ...TICKET_COMMAND_OPERATIONS,
  ...REPORT_OPERATIONS,
  ...HUDDLE_OPERATIONS,
];
