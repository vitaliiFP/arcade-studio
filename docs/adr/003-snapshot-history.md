# ADR 003 · Immutable snapshots and editing history

**Status** · Implemented. Pending explicit owner acceptance.

## Context and decision

Use validated pure commands and a capped history of 100 authored snapshots. Reuse unchanged document branches. Compared with inverse patches, snapshots simplify atomic batches, selection reconciliation and restoration of embedded assets.

## Consequences and validation

No-op and rejected commands produce no history entry. A completed gesture produces one entry. View flags and previews are transient. Undo restores the same resource values available in the original snapshot. Store contracts and the dual-framework drag suite verify those guarantees.
