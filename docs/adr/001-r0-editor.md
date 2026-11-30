# ADR 001 — R0 editor architecture

**Status** · Proposed. The local prototype implements the decisions below for verification.

## Context

Both frontends need to edit equivalent documents, apply the same rules, and project the same artwork. The initial vertical slice needs stable history and deterministic hierarchy traversal.

## Decision

Use an ordered list of roots and child IDs with one entry scene. Keep parent relationships derived. Validate every command through the domain and install its result through a shared editor store. Retain immutable document snapshots with structural sharing. A shared studio session projects render frames and hands them to an injected view adapter.

## Alternatives

Separate React and Vue document stores would require parallel validation and history implementations. Inverse commands or patches can reduce the memory cost of history if future project sizes warrant that change. A single parent pointer simplifies upward traversal and would also require a separate representation of sibling order.

## Consequences

Framework state tracks the external store snapshot. Full validation and projection run on authored edits. Pointer movement uses a transient projection, keeping intermediate frames out of document history. The history cap is 100 authored changes. Resource-aware retention belongs to the persistence milestone.

## Validation

Contract tests cover hierarchy rejection, atomic batches, history, matrix composition, drag previews, and renderer disposal. Playwright exercises the same editing and drag workflows against both frameworks.
