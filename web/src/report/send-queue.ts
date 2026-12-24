import {
  checkDraft,
  createDraft,
  type Draft,
  type DraftProblem,
  type Report,
} from "./report-draft.ts";
import type { Refusal, Sending } from "./reports.ts";

export const REPLAY_SECONDS_AT_MOST = 30;

/**
 * A report that left the form for the send queue. It never changes: v2 may have recorded it already,
 * so it is only ever sent again with the same body and the same idempotency key.
 */
export type QueuedReport = Readonly<
  | { report: Report; state: "waiting" | "sending" | "recorded" }
  | { report: Report; state: "refused"; refusal: Refusal }
>;

export type DraftNotice = Readonly<
  | { state: "sending" | "recorded" | "waiting"; report: Report }
  | { state: "refused"; refusal: Refusal }
>;

export type Reporting = Readonly<{
  draft: Draft;
  notice?: DraftNotice;
  queue: ReadonlyArray<QueuedReport>;
}>;

const QUEUED_STATE_AFTER = {
  recorded: "recorded",
  failed: "waiting",
} as const satisfies Record<
  Exclude<Sending["outcome"], "refused">,
  QueuedReport["state"]
>;

export const startReporting = (nodeId: number): Reporting => ({
  draft: createDraft(nodeId),
  queue: [],
});

const isUntouched = ({ category, title, description }: Draft): boolean =>
  category === undefined && title === "" && description === "";

const holdsTheDraft = (notice: DraftNotice | undefined): boolean =>
  notice?.state === "sending" || notice?.state === "refused";

const isSentAsWritten = (draft: Draft, report: Report): boolean =>
  draft.nodeId === report.nodeId &&
  draft.category === report.category &&
  draft.title.trim() === report.title &&
  draft.description.trim() === report.description;

// What was typed while the report was on its way is another report: it needs a key of its own.
const draftAfterSending = (draft: Draft, report: Report): Draft =>
  isSentAsWritten(draft, report)
    ? createDraft(draft.nodeId)
    : { ...draft, idempotencyKey: crypto.randomUUID() };

const withRefusedAsDraft = (reporting: Reporting): Reporting => {
  const refused = reporting.queue.find((queued) => queued.state === "refused");
  if (
    refused?.state !== "refused" ||
    holdsTheDraft(reporting.notice) ||
    !isUntouched(reporting.draft)
  ) {
    return reporting;
  }
  return {
    draft: refused.report,
    notice: { state: "refused", refusal: refused.refusal },
    queue: reporting.queue.filter((queued) => queued !== refused),
  };
};

export const restoreReporting = ({
  draft,
  notice,
  queue,
}: Reporting): Reporting => {
  const unsent = queue.map((queued): QueuedReport =>
    queued.state === "sending" ? { ...queued, state: "waiting" } : queued,
  );
  if (notice?.state === "sending") {
    return withRefusedAsDraft({
      draft: draftAfterSending(draft, notice.report),
      queue: [...unsent, { report: notice.report, state: "waiting" }],
    });
  }
  return notice?.state === "refused"
    ? { draft, notice, queue: unsent }
    : withRefusedAsDraft({ draft, queue: unsent });
};

export const reportingToKeep = ({
  draft,
  notice,
  queue,
}: Reporting): Reporting => ({
  draft,
  ...(notice && holdsTheDraft(notice) ? { notice } : {}),
  queue: queue.filter(({ state }) => state !== "recorded"),
});

export type DraftSent = Readonly<
  | { outcome: "sent"; reporting: Reporting; report: Report }
  | { outcome: "incomplete"; problems: ReadonlyArray<DraftProblem> }
>;

export const sendDraft = (reporting: Reporting): DraftSent => {
  if (reporting.notice?.state === "sending") {
    return { outcome: "sent", reporting, report: reporting.notice.report };
  }
  const checked = checkDraft(reporting.draft);
  if (checked.outcome === "incomplete") return checked;
  return {
    outcome: "sent",
    report: checked.report,
    reporting: {
      ...reporting,
      notice: { state: "sending", report: checked.report },
    },
  };
};

export const reportsWithoutAnswer = ({ queue }: Reporting): number =>
  queue.filter(({ state }) => state === "waiting" || state === "sending")
    .length;

export const reportsToReplay = ({ queue }: Reporting): ReadonlyArray<Report> =>
  queue.filter(({ state }) => state === "waiting").map(({ report }) => report);

const isReport = ({ report }: QueuedReport, idempotencyKey: string): boolean =>
  report.idempotencyKey === idempotencyKey;

export const replayReport = (
  reporting: Reporting,
  idempotencyKey: string,
): Reporting => ({
  ...reporting,
  queue: reporting.queue.map((queued) =>
    isReport(queued, idempotencyKey) && queued.state === "waiting"
      ? { ...queued, state: "sending" }
      : queued,
  ),
});

export type Answer = Readonly<{ idempotencyKey: string; sending: Sending }>;

type DraftAnswer = Readonly<{ report: Report; sending: Sending }>;

const settleDraft = (
  { draft, queue }: Reporting,
  { report, sending }: DraftAnswer,
): Reporting => {
  if (sending.outcome === "refused") {
    return {
      draft,
      notice: { state: "refused", refusal: sending.refusal },
      queue,
    };
  }
  const state = QUEUED_STATE_AFTER[sending.outcome];
  return {
    draft: draftAfterSending(draft, report),
    notice: { state, report },
    queue: [...queue, { report, state }],
  };
};

const settleQueued = (queued: QueuedReport, sending: Sending): QueuedReport => {
  if (queued.state === "recorded") return queued;
  return sending.outcome === "refused"
    ? { report: queued.report, state: "refused", refusal: sending.refusal }
    : { report: queued.report, state: QUEUED_STATE_AFTER[sending.outcome] };
};

export const settleReport = (
  reporting: Reporting,
  { idempotencyKey, sending }: Answer,
): Reporting => {
  const { notice, queue } = reporting;
  if (
    notice?.state === "sending" &&
    notice.report.idempotencyKey === idempotencyKey
  ) {
    return withRefusedAsDraft(
      settleDraft(reporting, { report: notice.report, sending }),
    );
  }
  const settledQueue = queue.map((queued) =>
    isReport(queued, idempotencyKey) ? settleQueued(queued, sending) : queued,
  );
  return withRefusedAsDraft({ ...reporting, queue: settledQueue });
};

// Recorded or waiting, a report sent from the form is in the queue; refused, it stays the draft.
export const hasLeftTheForm = (
  { queue }: Reporting,
  { idempotencyKey }: Report,
): boolean => queue.some((queued) => isReport(queued, idempotencyKey));

export const secondsBeforeReplay = (failedReplays: number): number =>
  Math.min(2 ** Math.max(failedReplays - 1, 0), REPLAY_SECONDS_AT_MOST);

/** What the operator is told of a report once v2 has answered it or the network has failed it. */
export type SendOutcome = Readonly<{
  state: "recorded" | "waiting";
  report: Report;
}>;

type StateBefore = QueuedReport["state"] | "sent from the form";

const statesBefore = ({
  notice,
  queue,
}: Reporting): ReadonlyMap<string, StateBefore> => {
  const states = new Map<string, StateBefore>(
    queue.map(({ report, state }) => [report.idempotencyKey, state]),
  );
  if (notice?.state === "sending") {
    states.set(notice.report.idempotencyKey, "sent from the form");
  }
  return states;
};

// A report is told waiting once, when the form's send fails, never again each time a replay fails.
const isNewOutcome = (
  state: QueuedReport["state"],
  before: StateBefore | undefined,
): state is SendOutcome["state"] =>
  (state === "recorded" && before !== undefined && before !== "recorded") ||
  (state === "waiting" && before === "sent from the form");

export const outcomesBetween = (
  before: Reporting,
  after: Reporting,
): ReadonlyArray<SendOutcome> => {
  const states = statesBefore(before);
  return after.queue.flatMap(({ report, state }) =>
    isNewOutcome(state, states.get(report.idempotencyKey))
      ? [{ state, report }]
      : [],
  );
};
