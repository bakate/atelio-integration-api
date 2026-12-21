# Hot spots

Questions the modeling raised and did not settle. Each one names where it will be decided, or says that milestone 1 leaves it open.

| #   | Question | Why it matters | Where it goes |
| :-- | :------- | :------------- | :------------ |
| HS1 | A ticket moves to a node outside a key's scope. What does that key's client receive? | It gets neither a new version nor a tombstone, so its copy keeps the ticket forever | Open after milestone 1, where no ticket changes node. A known limit of [ADR 0005](../adr/0005-incremental-sync-by-cursor.md) |
| HS2 | A change is committed late, with an update time earlier than the cursor. Is it missed? | It would break the promise that no ticket is lost | Settled by [ADR 0005](../adr/0005-incremental-sync-by-cursor.md): a sync stops at the start of the oldest transaction still open |
| HS3 | When a sync has caught up, what does the client keep to start the next one? | #6 leaves out `next_cursor` at the end, yet starts the next sync from the last cursor | Settled by [ADR 0005](../adr/0005-incremental-sync-by-cursor.md): every page returns `next_cursor`, and `has_more` tells the end |
| HS4 | How long are tombstones kept? | A client that syncs after they expire keeps ghost tickets and must start again from scratch | Settled by [ADR 0005](../adr/0005-incremental-sync-by-cursor.md): milestone 1 keeps them all |
| HS5 | Can a deviation be resolved without any action? | A fix made on the spot is common on a shop floor, but skips the plan | Open: writes are out of milestone 1 |
| HS6 | Who verifies the effectiveness, and how long after the resolution? | Verifying one's own fix, or too early, proves little | Open: writes are out of milestone 1 |
| HS7 | Does a change to an action make a new version of its ticket? | If not, an incremental sync never reports progress on the action plan | Open: to decide with the actions resource, out of milestone 1 |
| HS8 | Two tickets report the same deviation. Merge them, link them, or delete one? | Milestone 1 assumes one ticket per deviation | Open after milestone 1 |
