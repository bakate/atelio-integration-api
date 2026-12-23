import { z } from "zod";
import { callV2 } from "../entry-point/v2.ts";
import type { Line, Report } from "./report-draft.ts";

const Lines = z.object({
  data: z.array(z.object({ node_id: z.number(), name: z.string() })),
});

const ReportedTicket = z.object({ id: z.number() });

export type LinesReading = Readonly<
  { outcome: "read"; lines: ReadonlyArray<Line> } | { outcome: "failed" }
>;

export const listLinesToReportOn = async (): Promise<LinesReading> => {
  const answer = await callV2({ path: "/v2/lines", schema: Lines });
  return answer.outcome === "answered"
    ? { outcome: "read", lines: answer.body.data }
    : { outcome: "failed" };
};

export const REFUSALS = [
  "session ended",
  "unknown line",
  "invalid report",
] as const;

export type Refusal = (typeof REFUSALS)[number];

/** Refused: v2 answered why it will not record the report; failed: it did not answer. */
export type Sending = Readonly<
  { outcome: "recorded" | "failed" } | { outcome: "refused"; refusal: Refusal }
>;

const REFUSAL_BY_STATUS: Readonly<Partial<Record<number, Refusal>>> = {
  401: "session ended",
  404: "unknown line",
  422: "invalid report",
};

export const sendReport = async ({
  idempotencyKey,
  nodeId,
  category,
  title,
  description,
}: Report): Promise<Sending> => {
  const answer = await callV2({
    path: "/v2/tickets",
    schema: ReportedTicket,
    post: { node_id: nodeId, category, title, description },
    idempotencyKey,
  });
  if (answer.outcome === "answered") return { outcome: "recorded" };
  const refusal =
    answer.outcome === "refused" ? REFUSAL_BY_STATUS[answer.status] : undefined;
  return refusal ? { outcome: "refused", refusal } : { outcome: "failed" };
};
