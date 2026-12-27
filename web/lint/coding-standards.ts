import type { ESLint, Rule } from "eslint";

type CallExpression = Parameters<
  NonNullable<Rule.NodeListener["CallExpression"]>
>[0];

const SCENARIO_NAME = /^["'`]Given [\s\S]+, when [\s\S]+, then [\s\S]+["'`]$/;

const NOT_TEMPORAL =
  "Use `Temporal` for instants and date arithmetic, and `Intl` to show a date to a person.";

const TEST_FUNCTIONS = new Set(["test", "it"]);
const TEST_MODIFIERS = new Set([
  "concurrent",
  "each",
  "fail",
  "fails",
  "fixme",
  "for",
  "only",
  "runIf",
  "sequential",
  "skip",
  "skipIf",
]);

/** Follows `test.only`, `test.for(…)` and the like down to `test`. */
const isATestFunction = (callee: CallExpression["callee"]): boolean => {
  if (callee.type === "Identifier") return TEST_FUNCTIONS.has(callee.name);
  if (callee.type === "CallExpression")
    return (
      callee.callee.type === "MemberExpression" &&
      isATestFunction(callee.callee)
    );
  return (
    callee.type === "MemberExpression" &&
    callee.property.type === "Identifier" &&
    TEST_MODIFIERS.has(callee.property.name) &&
    isATestFunction(callee.object)
  );
};

// `test.for(cases)` returns the test function, and Playwright's `test.skip(condition, reason)` skips
// the running test: only a call that receives a body declares a test.
const declaresATest = ({ callee, arguments: received }: CallExpression) =>
  isATestFunction(callee) &&
  received
    .slice(1)
    .some(({ type }) =>
      ["ArrowFunctionExpression", "FunctionExpression"].includes(type),
    );

const refusing = (selector: string, message: string): Rule.RuleModule => ({
  create: (context) => ({
    [selector]: (node: Rule.Node) => context.report({ node, message }),
  }),
});

const scenarioName: Rule.RuleModule = {
  create: (context) => ({
    CallExpression: (node) => {
      const [name] = node.arguments;
      if (!name || !declaresATest(node)) return;
      if (SCENARIO_NAME.test(context.sourceCode.getText(name))) return;
      context.report({
        node: name,
        message:
          "Name the scenario `Given …, when …, then …`, in the words of GLOSSARY.md.",
      });
    },
  }),
};

const plugin: ESLint.Plugin = {
  rules: {
    "no-type-assertion": refusing(
      ":matches(TSAsExpression, TSTypeAssertion):not([typeAnnotation.typeName.name='const'])",
      "Parse the value with a Zod schema, or narrow its type, instead of asserting it. Only `as const` is allowed.",
    ),
    "named-arguments": refusing(
      ":function[params.length>2]:not([params.length=3][params.2.type='RestElement'])",
      "Take one object instead of three parameters or more, and pass it with named properties.",
    ),
    "no-date": refusing(
      ":matches(MemberExpression[property.name=/^toLocale(Date|Time)?String$/], MemberExpression[object.name='globalThis'][property.name='Date'], TSTypeReference[typeName.name='Date'])",
      NOT_TEMPORAL,
    ),
    "scenario-name": scenarioName,
  },
};

export default plugin;
