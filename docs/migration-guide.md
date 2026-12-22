# Migrating from v1 to v2

v1 is deprecated from 1 January 2027, and served until 1 January 2028 at the earliest: every v1 answer says so in its `Deprecation` and `Sunset` headers (ADR 0004). This guide maps each v1 call to its v2 equivalent, and says what changes in the warehouse your sync feeds.

Both versions answer at the same address, so you change your calls, never your host. The examples use:

```bash
export ATELIO=https://atelio-entry-point.onrender.com
```

The interactive reference of v2 is at [`$ATELIO/v2/reference`](https://atelio-entry-point.onrender.com/v2/reference), and its OpenAPI description at `$ATELIO/v2/openapi.json`.

## Why migrate

v1 pages by offset, latest update first. When a ticket changes or is deleted during your sync, the rows shift between two pages: some tickets are never returned, others twice, and a deleted ticket stays in your warehouse forever. v2 continues from a cursor instead, and returns a tombstone for each deleted ticket. Its promise: **no lost ticket, and never the same ticket version twice** (ADR 0005). `demo-sync` shows the difference on the same writes ([README](../README.md#the-demonstration-demo-sync)).

## 1. Get an API key

| | v1 | v2 |
| :-- | :-- | :-- |
| Credential | One organisation token, which sees every site | One API key per integration client |
| Header | `Authorization: Token <token>` | `Authorization: Bearer <API key>` |
| What it opens | The whole organisation | Its scope: one branch of the site hierarchy, such as a division or a site |
| What it allows | Everything v1 serves | Its permissions: `tickets:read` for the calls below |

Ask your organisation admin for a key scoped to the branch your BI covers, with the permission `tickets:read`. It is shown once: keep it in your secret store. A leaked key is revoked, and replaced by rotation with the same scope and permissions (ADR 0003).

## 2. Each v1 call, in v2

### The list of tickets → the incremental sync

**v1**, every ticket, page after page, by offset:

```bash
curl -H "Authorization: Token $ORGANISATION_TOKEN" "$ATELIO/v1/tickets?offset=0&limit=50"
curl -H "Authorization: Token $ORGANISATION_TOKEN" "$ATELIO/v1/tickets?offset=50&limit=50"
```

```json
{ "count": 5127, "next_offset": 50, "results": [{ "id": 1042, "...": "..." }] }
```

**v2**, the changes since your previous sync, page after page, by cursor:

```bash
curl -H "Authorization: Bearer $API_KEY" "$ATELIO/v2/tickets?limit=50"
curl -H "Authorization: Bearer $API_KEY" "$ATELIO/v2/tickets?limit=50&cursor=<next_cursor>"
```

```json
{
  "data": [
    { "id": 1042, "node_id": 57, "category": "safety", "title": "Guard rail missing", "state": "taken_on", "reported_at": "2026-11-03T07:42:00Z", "updated_at": "2026-11-04T13:05:12.418Z" },
    { "id": 977, "deleted_at": "2026-11-05T09:12:44.031Z" }
  ],
  "next_cursor": "WzIsIjIwMjYtMTEtMDVUMDk6MTI6NDQuMDMxWiIsOTc3XQ.5991e72f8a4c9492",
  "has_more": true
}
```

| v1 | v2 |
| :-- | :-- |
| `offset` | `cursor`: the `next_cursor` of the previous page, sent back exactly as it was returned |
| `next_offset`, `null` on the last page | `has_more`, `false` on the last page. `next_cursor` is still there: keep it |
| `count` | None. A sync returns changes, not a total: count the rows of your warehouse |
| `results` | `data`, with tickets and tombstones |
| `limit`: 50 by default, 200 at most | The same. An unreadable or out-of-range `limit` answers 400, where v1 ignored it |
| Latest update first | Oldest change first |
| Every ticket, every time | Only what changed since the cursor. Without one, from the beginning; with `updated_after`, from a time |

To load only part of the history on the first sync, start from a time instead of the beginning. Write the `+` of an offset as `%2B`:

```bash
curl -H "Authorization: Bearer $API_KEY" "$ATELIO/v2/tickets?updated_after=2026-12-01T00:00:00Z"
```

Send either `updated_after` or `cursor`, never both.

### One ticket → one ticket

```bash
curl -H "Authorization: Token $ORGANISATION_TOKEN" "$ATELIO/v1/tickets/1042"
curl -i -H "Authorization: Bearer $API_KEY" "$ATELIO/v2/tickets/1042"
```

The ticket has the same seven fields, with the same names and types: `id`, `node_id`, `category`, `title`, `state`, `reported_at`, `updated_at`.

Times are ISO 8601 in UTC in both versions, but not the same text: v1 always writes six digits of fraction, `2026-12-19T23:49:47.432000Z`, where v2 drops the trailing zeros, `2026-12-19T23:49:47.432Z`. Compare times as instants, never as strings, or every ticket will look changed when you switch.

v2 adds an `ETag`. Send it back in `If-None-Match` to learn, without downloading the ticket again, that it has not changed: the answer is then 304, without a body.

```bash
curl -i -H "Authorization: Bearer $API_KEY" -H 'If-None-Match: <ETag>' "$ATELIO/v2/tickets/1042"
```

### Errors

v1 answers `{ "detail": "…" }`; v2 answers a problem (RFC 9457), `application/problem+json`, with a `status`, a `title` and a `detail`. Rely on the `status`.

| Situation | v1 | v2 |
| :-- | :-- | :-- |
| Missing or unknown credential | 401 | 401. Also for a revoked key |
| A valid key without the permission | No such case | 403 |
| A malformed or edited cursor, a cursor of a key with another scope, an unreadable `updated_after` or `limit`, or both `cursor` and `updated_after` | No cursor; offset and limit are ignored when unreadable | 400 |
| Unknown ticket, or outside what the credential opens | 404 | 404 |
| Deleted ticket | 404, as if it never existed | 410, with its tombstone |
| v1 does not answer | 502 or 504 | Not concerned |

## 3. What changes in your warehouse

**Upsert by `id`.** A ticket changed during your sync comes back in its newer version, on a later page or in the next sync. Insert the tickets you do not have, and replace the ones you do. Never append: v2 does not promise "each ticket once", only "never the same version twice".

**Delete on a tombstone.** A row with `deleted_at` and no other field is a tombstone: delete your copy of that ticket. You may receive the tombstone of a ticket you never had: ignore it.

**Keep the cursor.** Store `next_cursor` once `has_more` is false, beside the data, in the same transaction if you can. The next sync starts from it, and returns only what changed since. With nothing new, it returns the same cursor.

**Clean up once.** v1 never mentioned deleted tickets, so your warehouse may hold ghost tickets. Your first v2 sync, without a cursor, returns a tombstone for every ticket deleted in your scope, and so removes them.

**Mind the scope.** A key sees its branch only. If your BI covers two divisions, either ask for a key on their organisation, or sync each division with its own key and its own cursor. A cursor answers 400 with a key on another scope: start a new sync without a cursor.

A sync then looks like this:

```text
cursor ← the cursor stored by the previous sync, or none
repeat
  page ← GET /v2/tickets?cursor=<cursor>
  for each row of page.data
    if row has deleted_at: delete the ticket row.id
    else: upsert the ticket row.id
  cursor ← page.next_cursor
until page.has_more is false
store cursor
```

## 4. Switch over

1. Run a v2 sync, without a cursor, into a copy of your warehouse, beside your v1 job.
2. Compare the two copies. Expect differences: the tickets v1 lost, and its ghost tickets.
3. Point your job at v2, keep its cursor, and stop the v1 job.

v2 only changes in ways ADR 0004 calls additive, such as a new field: ignore the fields you do not know.
