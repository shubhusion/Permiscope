# Five-developer trial plan

Purpose: decide whether to keep building Permiscope as a product. Run this after the v2.2.0
tooling is merged. Do not publish a release before the decision.

## Participants

Five developers who did not contribute to the project. At least two must use a coding agent
host daily; at least one must use Python or MCP rather than TypeScript.

## Protocol

1. Send the trial tarball from [trial-brief.md](./trial-brief.md) and the live site URL, and ask
   them to install Permiscope in a small project of their choice.
2. Observe silently for 20 minutes. Record where they hesitate, what they copy, and whether they
   open docs. Do not answer questions during the observation.
3. After 20 minutes, answer questions and record them verbatim.
4. Ask them to run `npx permiscope --demo` from the installed project and to govern one real action.
5. Ask them to return the next day and govern one more action without help.

## Recording sheet

| Developer | Host | Time to first governed action | Docs opened? | Returned next day? | Verbatim feedback |
|---|---|---|---|---|---|
| | | | | | |

Copy this table into an issue comment per participant. Remove credentials and repository paths.

## Go/no-go rule

- **Go:** at least three of five complete a governed action unaided, at least two return the
  next day, and at least one files an issue or contributes a PR.
- **No-go:** fewer than three complete a governed action, nobody returns, and there is no
  external contribution. Keep the project as a library/portfolio artifact and stop product
  framing; do not publish further releases on the assumption of demand.

Record the decision in `ROADMAP.md` with the date and the observed counts, not an opinion.
