# ADR 002 · Ordered hierarchy and scene components

**Status** · Implemented. Pending explicit owner acceptance.

## Context and decision

Root and child arrays define ownership and sibling draw order. Derive parent lookup from those arrays instead of storing both directions. Use a required Transform, an optional Sprite and optional Text. Validate hierarchy, uniqueness and asset references before installing a document.

## Consequences and validation

Reparenting preserves the world pose where a local transform can represent it. Shear is rejected. Editor-only collapse, visibility and locking live in transient snapshot metadata. Hierarchy, transform and editor-state tests cover the boundaries.
