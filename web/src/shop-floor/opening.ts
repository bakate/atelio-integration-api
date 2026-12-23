export const WAKING_UP_AFTER_SECONDS = 3;
// Render's free plan takes about a minute to start a stopped service.
export const USUAL_WAKE_UP_SECONDS = 60;
export const GIVE_UP_AFTER_SECONDS = 120;

export type Opening = Readonly<
  | { stage: "calling"; startedAt: number }
  | { stage: "ready" }
  | { stage: "failed" }
>;

export type OpeningView = Readonly<
  | { shown: "connecting" }
  | { shown: "waking up"; waitedSeconds: number; progress: number }
  | { shown: "longer than usual"; waitedSeconds: number; progress: null }
  | { shown: "ready" }
  | { shown: "failed" }
>;

export const describeOpening = (opening: Opening, now: number): OpeningView => {
  if (opening.stage !== "calling") return { shown: opening.stage };
  const waitedSeconds = Math.floor((now - opening.startedAt) / 1000);
  if (waitedSeconds < WAKING_UP_AFTER_SECONDS) return { shown: "connecting" };
  return waitedSeconds <= USUAL_WAKE_UP_SECONDS
    ? { shown: "waking up", waitedSeconds, progress: waitedSeconds }
    : { shown: "longer than usual", waitedSeconds, progress: null };
};
