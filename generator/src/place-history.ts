import type { History } from "./generate-history.ts";
import { DAY, HISTORY_END, isoTime } from "./tickets.ts";

const HISTORY_TODAY = Temporal.Instant.fromEpochMilliseconds(HISTORY_END)
  .toZonedDateTimeISO("UTC").toPlainDate();

/**
 * Moves every time of a history by whole days, so that its today is the given day: its huddles
 * ended the day before at 08:30, and what is stalled or due stays so.
 */
export const placeHistoryOn = (
  history: History,
  today: Temporal.PlainDate,
): History => {
  const shift = HISTORY_TODAY.until(today).total("days") * DAY;
  const moved = (time: string): string =>
    isoTime(Temporal.Instant.from(time).epochMilliseconds + shift);
  return {
    ...history,
    tickets: history.tickets.map((ticket) => ({
      ...ticket,
      reportedAt: moved(ticket.reportedAt),
      updatedAt: moved(ticket.updatedAt),
      deletedAt: ticket.deletedAt && moved(ticket.deletedAt),
    })),
    huddles: history.huddles.map((huddle) => ({
      ...huddle,
      endedAt: moved(huddle.endedAt),
      cursorUpdatedAt: moved(huddle.cursorUpdatedAt),
    })),
  };
};
