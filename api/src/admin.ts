import { runAdminCommand } from "./admin-command.ts";
import { connectNamingTarget } from "./database.ts";

const { database, close } = connectNamingTarget();
try {
  const { succeeded, message } = await runAdminCommand(database, Deno.args);
  if (succeeded) console.log(message);
  else console.error(message);
  Deno.exitCode = succeeded ? 0 : 1;
} finally {
  await close();
}
