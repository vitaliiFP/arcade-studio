# ADR 011 · Document replacement and concurrent storage

**Status** · Implemented. Pending explicit owner acceptance.

## Context and decision

Give imports a new local project ID. Flush pending writes before switching and atomically commit the incoming document before activation. Use generation guards for asynchronous work and transaction-level optimistic revision checks. Automatic merges would require their own conflict resolution contract.

## Consequences and validation

Replacement clears selection, history and transient controls. A conflicting tab retains the draft until the user exports it or explicitly reloads. Contract tests cover delayed writes and failed flushes, and browser tests use two tabs against the same IndexedDB origin.
