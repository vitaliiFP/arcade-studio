# ADR 007 · Constrained visual scripting

**Status** · Implemented. Pending explicit owner acceptance.

## Context and decision

Use typed execution, vector and boolean ports, with acyclic connections and authored depth-first edge ordering. Interpret an explicit node registry and convert node decisions to effects. A general scripting language would undermine the deterministic and portable project contract.

## Consequences and validation

The runtime enforces a per-tick graph budget and collision context. React and Vue share the graph editor implementation. Contract tests compare built-in and graph-driven gameplay. Browser tests verify cross-editor persistence.
