import { ESLint } from "eslint";

const LINTED_AS = {
  ts: "src/main.ts",
  vue: "src/App.vue",
  test: "tests/huddle.test.ts",
} as const;

export type LintedAs = keyof typeof LINTED_AS;

export const createSystemUnderTest = () => {
  const eslint = new ESLint();

  return {
    rulesBrokenBy: async (
      code: string,
      { as }: Readonly<{ as: LintedAs }>,
    ): Promise<ReadonlyArray<string | null>> => {
      const results = await eslint.lintText(code, { filePath: LINTED_AS[as] });
      return results.flatMap(({ messages }) =>
        messages.map(({ ruleId }) => ruleId),
      );
    },
  };
};
