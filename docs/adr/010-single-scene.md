# ADR 010 · One authored entry scene

**Status** · Implemented. Pending explicit owner acceptance.

## Context and decision

Use one authored scene for editing and play. Preserve the scene list and entry ID in the portable contract for compatibility. Adding scene switching would expand selection, history, runtime transitions and import semantics.

## Consequences and validation

Imports with multiple scenes fail before document replacement. Sample games configure actors, prefabs and collision rules in project data. Invariant tests exercise scene scope and runtime fixtures exercise independent IDs and rules.
