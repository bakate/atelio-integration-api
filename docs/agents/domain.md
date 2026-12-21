# Domain Docs

Single-context: one domain language at the repo root.

```
/
├── GLOSSARY.md
└── docs/
    ├── adr/          ← ADRs, index in README.md
    └── modeling/     ← Domain Storytelling and Event Storming artifacts
```

Before exploring, read `GLOSSARY.md` and the ADRs that touch the area you work in. If they don't exist yet, proceed silently.

When your output names a domain concept (issue title, test name, endpoint), use the glossary's term. A missing term is a signal: either you are inventing language, or there is a gap to resolve with `/domain-modeling`.

If a change contradicts an ADR, flag it instead of silently diverging.
