// @vitest-environment node
import { expect, test } from "vitest";
import { createSystemUnderTest, type LintedAs } from "./lint.system.ts";

type Example = Readonly<{ as: LintedAs; code: string }>;

const inAComponent = (script: string) =>
  `<script setup lang="ts">\n${script}\n</script>\n\n<template><div /></template>\n`;

const REFUSED: ReadonlyArray<Example & Readonly<{ rule: string }>> = [
  {
    as: "ts",
    code: "export const ticket = {} as Ticket;",
    rule: "atelio/no-type-assertion",
  },
  {
    as: "vue",
    code: inAComponent("defineExpose({} as Ticket);"),
    rule: "atelio/no-type-assertion",
  },
  {
    as: "ts",
    code: "export const move = (from: string, to: string, by: string) => from + to + by;",
    rule: "atelio/named-arguments",
  },
  {
    as: "ts",
    code: "export const shown = instant.toLocaleString();",
    rule: "atelio/no-date",
  },
  {
    as: "ts",
    code: 'export { Scope } from "../../api/src/scope.ts";',
    rule: "no-restricted-imports",
  },
  {
    as: "ts",
    code: "const read = async () => 1;\nread();",
    rule: "@typescript-eslint/no-floating-promises",
  },
  {
    as: "vue",
    code: inAComponent("const read = async () => 1;\nread();"),
    rule: "@typescript-eslint/no-floating-promises",
  },
  {
    as: "test",
    code: 'test("lists the tickets", () => {});',
    rule: "atelio/scenario-name",
  },
  {
    as: "test",
    code: "test(`lists ${count} tickets`, () => {});",
    rule: "atelio/scenario-name",
  },
  {
    as: "test",
    code: 'test.for([1])("lists %s tickets", () => {});',
    rule: "atelio/scenario-name",
  },
  {
    as: "test",
    code: 'test.skip("lists the tickets", () => {});',
    rule: "atelio/scenario-name",
  },
  {
    as: "test",
    code: 'it("lists the tickets", () => {});',
    rule: "atelio/scenario-name",
  },
  {
    as: "test",
    code: "test(NAME, () => {});",
    rule: "atelio/scenario-name",
  },
  {
    as: "test",
    code: 'test.concurrent.only("lists the tickets", () => {});',
    rule: "atelio/scenario-name",
  },
  { as: "ts", code: "export type Moment = Date;", rule: "atelio/no-date" },
  {
    as: "ts",
    code: "export const now = globalThis.Date.now();",
    rule: "atelio/no-date",
  },
  {
    as: "ts",
    code: "export const now = new Date();",
    rule: "no-restricted-globals",
  },
];

const ACCEPTED: ReadonlyArray<Example> = [
  {
    as: "test",
    code: 'test.skip(isOnAPhone, "The huddle is run on a tablet");',
  },
  { as: "ts", code: 'export const STATES = ["reported"] as const;' },
  {
    as: "ts",
    code: "export const log = (level: string, text: string, ...details: ReadonlyArray<string>) => [level, text, details];",
  },
  {
    as: "ts",
    code: 'export const upper = "a".toLocaleUpperCase();',
  },
  {
    as: "ts",
    code: "const read = async () => 1;\nvoid read();",
  },
  {
    as: "test",
    code: 'test("Given a ticket, when it is read, then it is shown", () => {});',
  },
  {
    as: "test",
    code: "test(`Given ${count} tickets, when they are listed, then ${count} show`, () => {});",
  },
  {
    as: "test",
    code: 'test.for([1])("Given %s tickets, when they are listed, then they show", () => {});',
  },
];

test.for(REFUSED)(
  "Given `$code`, when it is linted, then $rule refuses it",
  { timeout: 30_000 },
  async ({ as, code, rule }) => {
    const system = createSystemUnderTest();

    const broken = await system.rulesBrokenBy(code, { as });

    expect(broken).toEqual([rule]);
  },
);

test.for(ACCEPTED)(
  "Given `$code`, when it is linted, then no rule refuses it",
  { timeout: 30_000 },
  async ({ as, code }) => {
    const system = createSystemUnderTest();

    const broken = await system.rulesBrokenBy(code, { as });

    expect(broken).toEqual([]);
  },
);
