const SCENARIO_NAME = /^["'`]Given [\s\S]+, when [\s\S]+, then [\s\S]+["'`]$/;
const DATE_FORMATTER = /^toLocale(Date|Time)?String$/;

const NOT_A_SCENARIO =
  "Name the scenario `Given …, when …, then …`, in the words of GLOSSARY.md.";
const NOT_TEMPORAL =
  "Use `Temporal` for instants and date arithmetic, and `Intl` to show a date to a person.";

const isNamed = (node: Deno.lint.Node, name: string): boolean =>
  node.type === "Identifier" && node.name === name;

type Callable =
  | Deno.lint.ArrowFunctionExpression
  | Deno.lint.FunctionDeclaration
  | Deno.lint.FunctionExpression;

const takesThreeParameters = ({ params }: Callable): boolean =>
  params.filter(({ type }) => type !== "RestElement").length > 2;

const namesAProperty = ({ parent, range }: Deno.lint.Identifier): boolean => {
  const named = parent.type === "MemberExpression"
    ? parent.property
    : parent.type === "Property" || parent.type === "TSPropertySignature"
    ? parent.key
    : undefined;
  return named?.range[0] === range[0];
};

const isATestFunction = (callee: Deno.lint.Node): boolean => {
  if (callee.type !== "MemberExpression") return false;
  const { object, property } = callee;
  if (isNamed(object, "Deno")) return isNamed(property, "test");
  return (isNamed(property, "only") || isNamed(property, "ignore")) &&
    isATestFunction(object);
};

/** The name of a test, which is an argument or the `name` of its definition. */
const nameOfTest = (
  { arguments: [first] }: Deno.lint.CallExpression,
): Deno.lint.Node | undefined => {
  if (first?.type !== "ObjectExpression") return first;
  return first.properties
    .filter((property) => property.type === "Property")
    .find(({ key }) => isNamed(key, "name"))?.value;
};

const plugin: Deno.lint.Plugin = {
  name: "atelio",
  rules: {
    "no-type-assertion": {
      create: (context) => {
        const refuse = (
          node: Deno.lint.TSAsExpression | Deno.lint.TSTypeAssertion,
        ): void => {
          const { typeAnnotation: type } = node;
          if (
            type.type === "TSTypeReference" && isNamed(type.typeName, "const")
          ) {
            return;
          }
          context.report({
            node,
            message:
              "Parse the value with a Zod schema, or narrow its type, instead of asserting it. Only `as const` is allowed, and the one function that makes a branded type.",
          });
        };
        return { TSAsExpression: refuse, TSTypeAssertion: refuse };
      },
    },
    "named-arguments": {
      create: (context) => {
        const refuse = (node: Callable): void => {
          if (!takesThreeParameters(node)) return;
          context.report({
            node,
            message:
              "Take one object instead of three parameters or more, and pass it with named properties.",
          });
        };
        return {
          ArrowFunctionExpression: refuse,
          FunctionDeclaration: refuse,
          FunctionExpression: refuse,
        };
      },
    },
    "function-expression": {
      create: (context) => ({
        FunctionDeclaration: (node) =>
          context.report({
            node,
            message: "Write a function expression: `const name = () => …`.",
          }),
      }),
    },
    "type-over-interface": {
      create: (context) => ({
        TSInterfaceDeclaration: (node) =>
          context.report({
            node,
            message: "Write a `type` instead of an `interface`.",
          }),
      }),
    },
    "generic-array-type": {
      create: (context) => ({
        TSArrayType: (node) =>
          context.report({
            node,
            message:
              "Write `ReadonlyArray<Type>`, or `Array<Type>` when it must change, instead of `Type[]`.",
          }),
      }),
    },
    "no-date": {
      create: (context) => ({
        Identifier: (node) => {
          if (node.name !== "Date" || namesAProperty(node)) return;
          context.report({ node, message: NOT_TEMPORAL });
        },
        MemberExpression: (node) => {
          const { object, property } = node;
          if (property.type !== "Identifier") return;
          const readsTheGlobal = isNamed(object, "globalThis") &&
            property.name === "Date";
          if (!readsTheGlobal && !DATE_FORMATTER.test(property.name)) return;
          context.report({ node, message: NOT_TEMPORAL });
        },
      }),
    },
    "scenario-name": {
      create: (context) => ({
        CallExpression: (node) => {
          if (!isATestFunction(node.callee)) return;
          const name = nameOfTest(node);
          if (name && SCENARIO_NAME.test(context.sourceCode.getText(name))) {
            return;
          }
          context.report({ node: name ?? node, message: NOT_A_SCENARIO });
        },
      }),
    },
  },
};

export default plugin;
