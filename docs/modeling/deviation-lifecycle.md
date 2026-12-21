# Event Storming: the life of a deviation

From the deviation seen on the shop floor to a ticket closed because the fix is proven to hold: the PDCA loop. Terms are those of [`GLOSSARY.md`](../../GLOSSARY.md).

## The board

🟨 actor · 🟦 command · 🟧 event · 🟪 policy · 🟩 read model · 🟥 hot spot (numbered in [`hot-spots.md`](hot-spots.md))

```mermaid
flowchart TB
    subgraph PLAN["Plan"]
        operator(["Operator"]):::actor --> report["Report deviation"]:::command --> reported["DeviationReported"]:::event
        reported --> board[/"Tickets to take on"/]:::read
        board --> leader(["Team leader"]):::actor --> take["Take on deviation"]:::command --> taken["DeviationTakenOn"]:::event
        taken --> plan["Plan action"]:::command --> planned["ActionPlanned"]:::event
    end

    subgraph DO["Do"]
        planned --> todo[/"Action plan"/]:::read
        todo --> owner(["Action owner"]):::actor --> complete["Complete action"]:::command --> done["ActionDone"]:::event
        done --> ready{{"When every action is done,<br/>invite the ticket's owner to resolve"}}:::policy
        ready --> resolve["Resolve deviation"]:::command --> resolved["DeviationResolved"]:::event
    end

    subgraph CHECK["Check"]
        resolved --> due{{"When resolved, ask for an<br/>effectiveness verification"}}:::policy
        due --> toverify[/"Tickets to verify"/]:::read
        toverify --> verifier(["Verifier"]):::actor --> verify["Record effectiveness verification"]:::command
        verify --> verified["EffectivenessVerified"]:::event
        verify --> refuted["EffectivenessRefuted"]:::event
    end

    subgraph ACT["Act"]
        verified --> close{{"When verified, close the ticket"}}:::policy --> closed["TicketClosed"]:::event
        refuted --> reopen{{"When refuted, return the ticket<br/>to taken on"}}:::policy --> again(("Back to Plan:<br/>new actions"))
    end

    resolve -.- hs5>"HS5: resolve without any action?"]:::hotspot
    due -.- hs6>"HS6: who verifies, and when?"]:::hotspot
    done -.- hs7>"HS7: does a change to an action<br/>make a new ticket version?"]:::hotspot

    classDef actor fill:#fef08a,stroke:#a16207,color:#111827
    classDef command fill:#bfdbfe,stroke:#1d4ed8,color:#111827
    classDef event fill:#fdba74,stroke:#c2410c,color:#111827
    classDef policy fill:#e9d5ff,stroke:#7e22ce,color:#111827
    classDef read fill:#bbf7d0,stroke:#15803d,color:#111827
    classDef hotspot fill:#fecaca,stroke:#b91c1c,color:#111827
```

Deletion can happen in any state, so it sits beside the main flow:

```mermaid
flowchart LR
    leader(["Team leader"]):::actor --> delete["Delete ticket"]:::command --> deleted["TicketDeleted"]:::event
    deleted --> keep{{"When deleted, keep a tombstone"}}:::policy --> feed[/"Changes in the scope"/]:::read
    feed --> job(["Integration client"]):::actor
    hs4>"HS4: how long are tombstones kept?"]:::hotspot -.- keep

    classDef actor fill:#fef08a,stroke:#a16207,color:#111827
    classDef command fill:#bfdbfe,stroke:#1d4ed8,color:#111827
    classDef event fill:#fdba74,stroke:#c2410c,color:#111827
    classDef policy fill:#e9d5ff,stroke:#7e22ce,color:#111827
    classDef read fill:#bbf7d0,stroke:#15803d,color:#111827
    classDef hotspot fill:#fecaca,stroke:#b91c1c,color:#111827
```

## The states of a ticket

```mermaid
stateDiagram-v2
    state "taken on" as taken_on
    [*] --> reported: DeviationReported
    reported --> taken_on: DeviationTakenOn
    taken_on --> taken_on: ActionPlanned, ActionDone
    taken_on --> resolved: DeviationResolved
    resolved --> closed: EffectivenessVerified
    resolved --> taken_on: EffectivenessRefuted
    closed --> [*]
```

## What the board settles

- **A deviation and its ticket are two things.** `Deviation…` events tell what happens to the fact; `TicketClosed` and `TicketDeleted` concern only its record.
- **Four states.** Having an action plan is not a state: a ticket stays taken on while its actions are planned and carried out.
- **Resolved is not closed.** Resolving is the owner's claim; closing needs a positive effectiveness verification, and follows from it automatically.
- **A refuted verification loops back.** The ticket returns to taken on and gets new actions. Those already done stay in its action plan, as the record of what did not work.

Milestone 1 reads this life cycle and does not drive it: the generator produces the tickets, and the API only serves them.
