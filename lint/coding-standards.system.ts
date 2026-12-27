import plugin from "./coding-standards.ts";

export const createSystemUnderTest = () => ({
  rulesBrokenBy: (code: string): ReadonlyArray<string> =>
    Deno.lint.runPlugin(plugin, "example.ts", code).map(({ id }) => id),
});
