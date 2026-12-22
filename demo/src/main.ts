import { connect, databaseUrl } from "@atelio/api/database";
import { z } from "zod";
import { runDemoSync } from "./demo-sync.ts";
import { formatReport, keepsThePromise } from "./format-report.ts";

const USAGE =
  "Usage: ORGANISATION_TOKEN=<v1 token> deno task demo-sync <entry point URL> [seed]";

const Arguments = z.tuple([
  z.url({ protocol: /^https?$/ }),
  z.coerce.number().int().default(42),
]);

const parsedArguments = Arguments.safeParse(Deno.args);
const organisationToken = Deno.env.get("ORGANISATION_TOKEN");
if (!parsedArguments.success || !organisationToken) {
  console.error(USAGE);
  Deno.exit(1);
}
const [entryPoint, seed] = parsedArguments.data;

const { database, close } = connect(databaseUrl());
try {
  const report = await runDemoSync(database, {
    entryPoint,
    organisationToken,
    seed,
  });
  console.log(formatReport(report, entryPoint));
  Deno.exitCode = keepsThePromise(report.v2) ? 0 : 1;
} finally {
  await close();
}
