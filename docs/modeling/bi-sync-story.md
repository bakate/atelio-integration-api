# Domain Storytelling: syncing tickets into the BI

**Scenario**: the data team of a food-industry group (40 sites in 2 divisions) syncs its tickets into its BI. Fictional, like every figure in this repo.

**How to read it**: rounded boxes are actors (people or systems), rectangles are work objects. Follow the numbers. Terms are those of [`GLOSSARY.md`](../../GLOSSARY.md); open questions are in [`hot-spots.md`](hot-spots.md).

## Today, through v1

```mermaid
flowchart LR
    leader(["Team leader"]):::actor
    job(["BI sync job<br/>(integration client)"]):::actor
    v1(["v1 API"]):::actor
    manager(["Division manager"]):::actor
    data(["Data team"]):::actor

    token["Organisation token"]:::object
    pages["Pages of tickets,<br/>by offset"]:::object
    ticket["Ticket"]:::object
    warehouse["BI warehouse"]:::object
    dashboard["Dashboard"]:::object

    data -->|"1: gives the job"| token
    job -->|"2: presents"| token
    token -->|"3: opens every site of"| v1
    v1 -->|"4: returns, one at a time"| pages
    leader -->|"5: updates or deletes, between two pages"| ticket
    ticket -->|"6: shifts the rows of"| pages
    job -->|"7: collects"| pages
    job -->|"8: loads what it got into"| warehouse
    warehouse -->|"9: feeds"| dashboard
    manager -->|"10: decides from wrong figures in"| dashboard
    data -->|"11: repairs by hand"| warehouse

    classDef actor fill:#dbeafe,stroke:#1d4ed8,color:#111827
    classDef object fill:#fef9c3,stroke:#a16207,color:#111827
```

### Pain points

| Step | What happens | Effect |
| :--- | :----------- | :----- |
| 3 | One token per organisation sees every site | A division cannot give its BI access to its own sites only |
| 5–7 | The list is sorted by latest update first. A ticket not read yet is updated and jumps to the top, behind the reader | **Lost ticket** |
| 5–7 | That same jump pushes the last ticket already read onto the next page | **Duplicated ticket** |
| 5–7 | A ticket already read is deleted, so the rest moves up by one and the next ticket is skipped | **Lost ticket** |
| 5, 8 | A deleted ticket vanishes from v1, and nothing tells the job | **Ghost ticket** in the warehouse, forever |
| 8 | v1 is not versioned: a release may change what the job receives | The sync breaks at each release |

## Tomorrow, through v2

```mermaid
flowchart LR
    admin(["Organisation admin"]):::actor
    leader(["Team leader"]):::actor
    job(["BI sync job<br/>(integration client)"]):::actor
    v2(["v2 API"]):::actor
    manager(["Division manager"]):::actor

    key["API key: tickets:read,<br/>scoped to one division"]:::object
    changes["Changes in the scope:<br/>tickets and tombstones"]:::object
    ticket["Ticket"]:::object
    warehouse["BI warehouse"]:::object
    dashboard["Dashboard"]:::object

    admin -->|"1: issues"| key
    job -->|"2: presents"| key
    key -->|"3: opens one branch of"| v2
    job -->|"4: asks what changed since the last sync"| v2
    v2 -->|"5: returns, from a cursor"| changes
    leader -->|"6: updates or deletes, between two pages"| ticket
    ticket -->|"7: joins, as a newer version or a tombstone, the end of"| changes
    job -->|"8: collects"| changes
    job -->|"9: upserts tickets and applies tombstones in"| warehouse
    warehouse -->|"10: feeds"| dashboard
    manager -->|"11: decides from"| dashboard

    classDef actor fill:#dbeafe,stroke:#1d4ed8,color:#111827
    classDef object fill:#fef9c3,stroke:#a16207,color:#111827
```

### What the story settles

- **The sync's promise**: no lost ticket, and never the same version twice. It is not "each ticket exactly once": a ticket changed during the sync may come back in a newer version, so the job upserts by the ticket's identity.
- **Deletion is information**: the job learns of it through a tombstone, within its scope.
- **The scope is a branch**, here a division. That is why the division belongs to the site hierarchy.
- **v1 keeps working** while the data team migrates: its job changes when the team decides, not when Atelio releases.
