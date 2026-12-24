import { execFileSync } from "node:child_process";
import { TEST_DATABASE_URL } from "./test-database.ts";

// The scenarios read the demonstration zone of a fixed seed, as the demonstration does.
const SEED = "42";

const runGeneratorTask = (...task: ReadonlyArray<string>) =>
  execFileSync("deno", ["task", ...task], {
    cwd: "../generator",
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: "inherit",
  });

export const loadTheSeededHistory = () => runGeneratorTask("load", SEED);

// Emptied afterwards: the API's suites refuse a test database they did not fill.
export default () => {
  loadTheSeededHistory();
  return () => {
    runGeneratorTask("empty");
  };
};
