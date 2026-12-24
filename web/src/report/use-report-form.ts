import {
  computed,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  type ShallowRef,
  watch,
  type WritableComputedRef,
} from "vue";
import {
  type Draft,
  type DraftProblem,
  lineToPrefill,
} from "./report-draft.ts";
import { keepReporting, resumeKeptReporting } from "./report-storage.ts";
import {
  type LinesReading,
  listLinesToReportOn,
  sendReport,
} from "./reports.ts";
import {
  outcomesBetween,
  type Reporting,
  replayReport,
  reportsToReplay,
  reportsWithoutAnswer,
  secondsBeforeReplay,
  type SendOutcome,
  sendDraft,
  settleReport,
  startReporting,
} from "./send-queue.ts";

type Field = Exclude<keyof Draft, "idempotencyKey">;

type MountedReporting = Readonly<{ reporting: ShallowRef<Reporting> }>;

const mountedReporting = shallowRef<MountedReporting>();

export const reportsInTheSendQueue = computed(() =>
  mountedReporting.value
    ? reportsWithoutAnswer(mountedReporting.value.reporting.value)
    : 0,
);

export type ReportFormMember = Readonly<{
  memberId: number;
  memberNodeId: number;
}>;

export const useReportForm = (
  { memberId, memberNodeId }: ReportFormMember,
  tell: (outcome: SendOutcome) => void,
) => {
  const lines = ref<LinesReading>();
  const reporting = shallowRef(startReporting(memberNodeId));
  const problems = ref<ReadonlyArray<DraftProblem>>([]);
  let failedReplays = 0;
  let replaying = false;
  let nextReplay: ReturnType<typeof setTimeout> | undefined;
  let unmounted = false;
  let restored = false;

  const fieldOf = <Key extends Field>(
    key: Key,
  ): WritableComputedRef<Draft[Key]> =>
    computed({
      get: () => reporting.value.draft[key],
      set: (value) => {
        reporting.value = {
          ...reporting.value,
          draft: { ...reporting.value.draft, [key]: value },
        };
      },
    });

  const scheduleReplay = () => {
    clearTimeout(nextReplay);
    if (unmounted || replaying) return;
    if (reportsToReplay(reporting.value).length === 0) {
      failedReplays = 0;
      return;
    }
    failedReplays += 1;
    nextReplay = setTimeout(replay, secondsBeforeReplay(failedReplays) * 1000);
  };

  const replay = async () => {
    if (replaying) return;
    clearTimeout(nextReplay);
    replaying = true;
    for (const report of reportsToReplay(reporting.value)) {
      reporting.value = replayReport(reporting.value, report.idempotencyKey);
      const sending = await sendReport(report);
      reporting.value = settleReport(reporting.value, {
        idempotencyKey: report.idempotencyKey,
        sending,
      });
    }
    replaying = false;
    scheduleReplay();
  };

  const replayAtOnce = () => {
    failedReplays = 0;
    void replay();
  };

  const list = async () => {
    lines.value = undefined;
    lines.value = await listLinesToReportOn();
    const line =
      lines.value.outcome === "read"
        ? lineToPrefill(lines.value.lines, reporting.value.draft.nodeId)
        : undefined;
    if (line) nodeId.value = line.node_id;
  };

  const send = async () => {
    const sent = sendDraft(reporting.value);
    if (sent.outcome === "incomplete") {
      problems.value = sent.problems;
      return;
    }
    problems.value = [];
    reporting.value = sent.reporting;
    const sending = await sendReport(sent.report);
    reporting.value = settleReport(reporting.value, {
      idempotencyKey: sent.report.idempotencyKey,
      sending,
    });
    scheduleReplay();
  };

  const nodeId = fieldOf("nodeId");

  const mounted: MountedReporting = { reporting };
  mountedReporting.value = mounted;

  watch(reporting, (current, before) => {
    if (restored) void keepReporting(memberId, current);
    outcomesBetween(before, current).forEach(tell);
  });

  onMounted(async () => {
    const kept = await resumeKeptReporting(memberId);
    if (kept) reporting.value = kept;
    restored = true;
    window.addEventListener("online", replayAtOnce);
    void replay();
    await list();
  });

  onUnmounted(() => {
    unmounted = true;
    if (mountedReporting.value === mounted) mountedReporting.value = undefined;
    clearTimeout(nextReplay);
    window.removeEventListener("online", replayAtOnce);
  });

  return {
    lines,
    nodeId,
    category: fieldOf("category"),
    title: fieldOf("title"),
    description: fieldOf("description"),
    problems,
    notice: computed(() => reporting.value.notice),
    queue: computed(() => reporting.value.queue),
    list,
    send,
  };
};
