# ADR 006 · Arcade physics and reusable prefabs

**Status** · Implemented. Pending explicit owner acceptance.

## Context and decision

Use a bounded, fixed-step velocity simulation and swept circle/box contacts. Configure movement, timed spawning, colliders, variables and ordered actions in project data. A general rigid-body solver would add behavior and tuning outside the arcade games in scope.

## Consequences and validation

A prefab can attach a detached hierarchy that reuses scene components. Its part IDs, parent links and per-part actors resolve within the instance. The whole subtree is counted against the runtime entity limit before insertion. Space Shooter, Breakout and compound prefab tests exercise the same runtime.
