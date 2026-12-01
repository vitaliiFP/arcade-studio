# ADR 009 · Shared studio session and frame projection

**Status** · Implemented. Pending explicit owner acceptance.

## Context and decision

Use one per-instance application facade and one read-only frame contract. Compose framework bindings, IndexedDB, input and PixiJS at the browser boundary. Keep game simulation and GPU objects out of the authored model.

## Consequences and validation

Editor frames include transient interaction state. Runtime frames go directly to the renderer. The renderer owns texture disposal and validates asynchronous image completions against the current cache entry. Package checks and shared session and lifecycle tests verify dependency direction and cleanup.
