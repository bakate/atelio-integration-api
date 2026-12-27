import { assertEquals } from "@std/assert";
import { createSystemUnderTest } from "./coding-standards.system.ts";

const REFUSED = {
  "atelio/no-type-assertion": [
    "export const scope = { nodeId: 1 } as Scope;",
    "export const scope = <Scope>{ nodeId: 1 };",
  ],
  "atelio/named-arguments": [
    "export const move = (from: string, to: string, by: string) => from + to + by;",
    "export const mover = { move: function (from, to, by) {} };",
  ],
  "atelio/function-expression": ["export function move() {}"],
  "atelio/type-over-interface": ["export interface Ticket {}"],
  "atelio/generic-array-type": [
    "export type Tickets = Ticket[];",
    "export type Tickets = readonly Ticket[];",
  ],
  "atelio/no-date": [
    "export const now = new Date();",
    "export const now = Date.now();",
    "export const now = Date();",
    "export const now = globalThis.Date.now();",
    "export type Moment = Date;",
    "export const shown = instant.toLocaleString();",
    "export const shown = instant?.toLocaleDateString('en');",
  ],
  "atelio/scenario-name": [
    'Deno.test("lists the tickets", () => {});',
    'Deno.test("Given a ticket, then it is listed", () => {});',
    "Deno.test(`lists ${count} tickets`, () => {});",
    'Deno.test({ name: "lists the tickets", fn: () => {} });',
    'Deno.test.only("lists the tickets", () => {});',
    'Deno.test.ignore("lists the tickets", () => {});',
    "Deno.test(NAME, () => {});",
    "Deno.test(() => {});",
  ],
} as const;

const ACCEPTED = [
  "export const STATES = ['reported'] as const;",
  "export const STATES = { reported: 1 } as const satisfies Record<string, number>;",
  "export const move = (from: string, to: string) => from + to;",
  "export const log = (level: string, text: string, ...details: ReadonlyArray<string>) => details;",
  "export type Ticket = Readonly<{ id: number }>;",
  "export const now = Temporal.Now.instant();",
  "export const shown = new Intl.DateTimeFormat('en').format(instant);",
  "export const upper = name.toLocaleUpperCase();",
  "export const read = headers.Date;",
  "export const headers = { Date: 'today' };",
  'Deno.test({ name: "Given a ticket, when it is read, then it is shown", fn: () => {} });',
  'Deno.test.only("Given a ticket, when it is read, then it is shown", () => {});',
  'Deno.test("Given a ticket, when it is read, then it is shown", () => {});',
  "Deno.test(`Given ${count} tickets, when they are listed, then ${count} show`, () => {});",
];

for (const [rule, examples] of Object.entries(REFUSED)) {
  for (const code of examples) {
    Deno.test(`Given \`${code}\`, when it is linted, then ${rule} refuses it`, () => {
      const system = createSystemUnderTest();

      const broken = system.rulesBrokenBy(code);

      assertEquals(broken, [rule]);
    });
  }
}

for (const code of ACCEPTED) {
  Deno.test(`Given \`${code}\`, when it is linted, then no rule refuses it`, () => {
    const system = createSystemUnderTest();

    const broken = system.rulesBrokenBy(code);

    assertEquals(broken, []);
  });
}
