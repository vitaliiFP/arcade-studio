# ADR 008 · Measure rendering, collisions and framework interactions separately

**Status** · Implemented. Pending explicit owner acceptance.

## Context and decision

Use deterministic browser fixtures with repeated warm-up and measurement periods. Measure production-build UI interactions in both frameworks, PixiJS rendering independently, and fixed-step collisions before and after the broad-phase change.

## Consequences and validation

Frame cadence, renderer submission time, UI latency and simulation time answer different questions. Raw samples and reproduction commands are in the [performance report](../performance.md). Results describe the recorded workload and environment.
