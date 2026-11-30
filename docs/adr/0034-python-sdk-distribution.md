# 34. Python SDK distribution and runnable examples

- Status: Accepted
- Date: 2026-11-30

## Context

The Python SDK was a stdlib-only client in `python/permiscope` with tests driven by `PYTHONPATH=python`. A `pyproject.toml` was not committed, PyPI returned 404 for `permiscope`, and no document showed a `pip install` command. Framework "examples" defined mock `Tool`/`Agent` classes and imported repository source; `docs/integrations.md` also showed a three-argument `act()` call that does not exist.

## Decision

- Add `python/pyproject.toml` so the SDK can be built and published as `permiscope` on PyPI. Publication itself requires explicit approval and is not part of this change.
- Document `pip install permiscope` as the install path, with a checkout-based fallback until publication.
- Replace the LangChain example with a runnable `@langchain/core/tools` example that imports the public `permiscope` package and includes an explicit smoke script.
- Correct the CrewAI snippet: identity comes from `defaultAgentId` or a `principalProvider`, never a third argument to `act()`.

## Consequences

- Python users get one documented install path that will work once published.
- The example has real dependencies and is not executable from the repo root without installing them; that is stated in its header.
- Package name `permiscope` is shared with the npm package, which is intentional: one product, two language distributions. Publishing both must stay version-aligned.

## Alternatives

- **Keep vendoring the SDK via `PYTHONPATH`** — rejected: not usable from an installed project and invisible to package managers.
- **Use a separate PyPI name** — rejected: splits the brand and complicates docs.
- **Keep mock framework examples** — rejected: they teach an API that does not exist.
