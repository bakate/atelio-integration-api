# ADR 0017: a huddle keeps the cursor it read up to, and the zone's cursors only move on

Status: accepted (2026-12-23). Applies ADR 0005 to the huddle.

## Context

The next huddle of a zone starts where the last one stopped (#40). "Where it stopped" could be the time the team lead ends the huddle, or the position the screen had read when it was opened. A huddle lasts minutes, during which operators keep reporting, and a transaction can commit late, as for a sync (ADR 0005, HS2). Several team leads, on several tablets, may end the same zone's huddle.

## Decision

**`GET /v2/huddles/current` returns the `cursor` the huddle has read up to, and `POST /v2/huddles/current/end` sends it back.** It is ADR 0005's cursor: the zone's latest change before the oldest transaction still open. A ticket reported while the huddle is open, or committed late, lies after it, and comes at the next huddle.

**Ending a huddle records it only when its cursor goes past the zone's last one**, and otherwise answers that huddle with 200. Ending it twice records nothing new, and a tablet opened before a colleague ended the huddle cannot bring the next one back.

The cursor is not signed, as in ADR 0005, but one at or past the settled time answers 400. The settled time never goes back, so every cursor a huddle returned lies before it. A cursor built ahead of it would otherwise hide every later ticket from the zone's huddles, for good, since its cursors only move on. A member who builds one behind it only chooses where their zone's next huddle starts, as ending a huddle does.

## Alternatives set aside

- **The time the huddle ends.** No request from the screen to trust, but every report made during the huddle, and every change committed late, would be behind the next one's start: never shown.
- **Recording every ending.** The last huddle would be whichever ended last, so a stale tablet would move the zone's start back and show again what was reviewed.

## Consequences

- A change committed after the settled time but read by the groups is shown at this huddle and at the next: shown twice, never lost.
- Two endings at the same instant may both be recorded. Harmless: the furthest cursor is still the start, and the demonstration has one team lead per zone.

## What would reopen it

Team leads of one zone who often end its huddle at the same moment: the ending would then take a lock on the zone, or the database refuse a second huddle with the same cursor.
