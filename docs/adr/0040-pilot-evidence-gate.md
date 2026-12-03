# 40. Pilot evidence gates infrastructure expansion

- Status: Accepted
- Date: 2026-12-03
- Relates to: [#218](https://github.com/shubhusion/Permiscope/issues/218), [#279](https://github.com/shubhusion/Permiscope/issues/279), [#286](https://github.com/shubhusion/Permiscope/issues/286), [#287](https://github.com/shubhusion/Permiscope/issues/287), [ADR-0018](./0018-branching-and-release-model.md)

## Context

The roadmap had accumulated infrastructure work — distributed approvals, cross-host
budget stores, a hosted console and broad host expansion — before Permiscope had
completed a real internal-agent approval and evidence workflow or a five-developer
trial. Building those first would add operational surface without evidence that the core
workflow is useful or that the assumed bottlenecks are real.

## Decision

Treat [#218](https://github.com/shubhusion/Permiscope/issues/218),
[#279](https://github.com/shubhusion/Permiscope/issues/279),
[#286](https://github.com/shubhusion/Permiscope/issues/286) and
[#287](https://github.com/shubhusion/Permiscope/issues/287) as the validation gate.
Do not start distributed or hosted infrastructure until #287 records pilot evidence and
the maintainers decide which items that evidence justifies.

Release integrity (#285), the private dashboard path (#250), measurement (#248) and
service logging (#246) stay in **Now** because they support running the pilots and
shipping fixes.

## Consequences

Roadmap ordering is explicit: **Now** contains validation and trial operations,
**Next** contains candidates contingent on evidence, and **Later** holds distributed
and hosted work. New infrastructure issues should cite the pilot evidence that
justifies them. Some anticipated work is deliberately delayed and may be cancelled if
the pilots do not validate it.

## Alternatives

- Build the anticipated infrastructure first. This is faster if the assumptions are
  right, but expensive and likely to solve the wrong bottlenecks.
- Keep a flat idea list. This avoids committing to sequencing, but repeats the drift
  that put infrastructure ahead of validation.
