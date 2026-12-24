import type { Category } from "../shop-floor/categories.ts";

// As v2 bounds them: the app tells the member before v2 refuses.
export const TITLE_MAXIMUM_LENGTH = 120;
export const DESCRIPTION_MAXIMUM_LENGTH = 1000;
export const TITLE_COUNT_SHOWN_FROM = TITLE_MAXIMUM_LENGTH - 20;

export type Line = Readonly<{ node_id: number; name: string }>;

/**
 * A report being written. Its idempotency key is created with it and sent with every send, so that
 * sending it again never records a second ticket.
 */
export type Draft = Readonly<{
  idempotencyKey: string;
  nodeId: number;
  category?: Category;
  title: string;
  description: string;
}>;

export type Report = Readonly<Required<Draft>>;

export const createDraft = (nodeId: number): Draft => ({
  idempotencyKey: crypto.randomUUID(),
  nodeId,
  title: "",
  description: "",
});

/** The member's own line, or the first of their branch for a team lead. */
export const lineToPrefill = (
  lines: ReadonlyArray<Line>,
  memberNodeId: number,
): Line | undefined =>
  lines.find(({ node_id }) => node_id === memberNodeId) ?? lines[0];

export const DRAFT_PROBLEMS = [
  "no category",
  "no title",
  "title too long",
  "description too long",
] as const;

export type DraftProblem = (typeof DRAFT_PROBLEMS)[number];

export const PROBLEM_FIELDS = {
  "no category": "category",
  "no title": "title",
  "title too long": "title",
  "description too long": "description",
} as const satisfies Record<DraftProblem, keyof Draft>;

export type FieldWithProblem = (typeof PROBLEM_FIELDS)[DraftProblem];

export const lengthSent = (text: string): number => text.trim().length;

const HAS_PROBLEM = {
  "no category": ({ category }) => category === undefined,
  "no title": ({ title }) => lengthSent(title) === 0,
  "title too long": ({ title }) => lengthSent(title) > TITLE_MAXIMUM_LENGTH,
  "description too long": ({ description }) =>
    lengthSent(description) > DESCRIPTION_MAXIMUM_LENGTH,
} as const satisfies Record<DraftProblem, (draft: Draft) => boolean>;

export type DraftCheck = Readonly<
  | { outcome: "ready"; report: Report }
  | { outcome: "incomplete"; problems: ReadonlyArray<DraftProblem> }
>;

export const problemsOf = (draft: Draft): ReadonlyArray<DraftProblem> =>
  DRAFT_PROBLEMS.filter((problem) => HAS_PROBLEM[problem](draft));

export const checkDraft = (draft: Draft): DraftCheck => {
  const problems = problemsOf(draft);
  const { category } = draft;
  return problems.length > 0 || category === undefined
    ? { outcome: "incomplete", problems }
    : {
        outcome: "ready",
        report: {
          ...draft,
          category,
          title: draft.title.trim(),
          description: draft.description.trim(),
        },
      };
};
