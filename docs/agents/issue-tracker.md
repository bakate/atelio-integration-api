# Issue tracker: GitHub

Issues and specs live as GitHub issues on `bakate/atelio-integration-api`. Use the `gh` CLI.

- Create: `gh issue create --title "..." --body "..."` (heredoc for multi-line bodies)
- Read: `gh issue view <number> --comments`
- List: `gh issue list --state open --milestone "<milestone>"`
- Comment: `gh issue comment <number> --body "..."`
- Close: `gh issue close <number> --comment "..."`

Each issue is one slice: "What to build", "Acceptance criteria", "Blocked by". One PR per slice, closing its issue.
