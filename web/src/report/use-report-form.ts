import { computed, onMounted, ref, type WritableComputedRef } from "vue";
import {
  checkDraft,
  createDraft,
  type Draft,
  type DraftProblem,
  lineToPrefill,
} from "./report-draft.ts";
import {
  type LinesReading,
  listLinesToReportOn,
  type Refusal,
  sendReport,
} from "./reports.ts";

export type SendingState = Readonly<
  | { state: "sending" }
  | { state: "recorded"; title: string }
  | { state: "refused"; refusal: Refusal }
  | { state: "failed" }
>;

type Field = Exclude<keyof Draft, "idempotencyKey">;

export const useReportForm = (memberNodeId: number) => {
  const lines = ref<LinesReading>();
  const draft = ref<Draft>(createDraft(memberNodeId));
  const problems = ref<ReadonlyArray<DraftProblem>>([]);
  const sending = ref<SendingState>();

  const fieldOf = <Key extends Field>(
    key: Key,
  ): WritableComputedRef<Draft[Key]> =>
    computed({
      get: () => draft.value[key],
      set: (value) => {
        draft.value = { ...draft.value, [key]: value };
      },
    });

  const list = async () => {
    lines.value = undefined;
    lines.value = await listLinesToReportOn();
    const line =
      lines.value.outcome === "read"
        ? lineToPrefill(lines.value.lines, memberNodeId)
        : undefined;
    if (line) draft.value = { ...draft.value, nodeId: line.node_id };
  };

  // Sent again while it is on its way, as by a double tap, the draft keeps its key: v2 records it
  // once. The answers to a draft already recorded change nothing.
  const send = async () => {
    const sent = draft.value;
    const checked = checkDraft(sent);
    if (checked.outcome === "incomplete") {
      problems.value = checked.problems;
      return;
    }
    problems.value = [];
    sending.value = { state: "sending" };
    const sendingDone = await sendReport(checked.report);
    if (draft.value.idempotencyKey !== sent.idempotencyKey) return;
    if (sendingDone.outcome === "recorded") {
      sending.value = { state: "recorded", title: checked.report.title };
      draft.value = createDraft(sent.nodeId);
      return;
    }
    sending.value =
      sendingDone.outcome === "refused"
        ? { state: "refused", refusal: sendingDone.refusal }
        : { state: "failed" };
  };

  onMounted(list);

  return {
    lines,
    nodeId: fieldOf("nodeId"),
    category: fieldOf("category"),
    title: fieldOf("title"),
    description: fieldOf("description"),
    problems,
    sending,
    list,
    send,
  };
};
