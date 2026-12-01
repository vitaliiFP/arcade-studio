# Architecture

```mermaid
flowchart TD
  React --> Bindings
  Vue --> Bindings
  Bindings[Browser composition] --> Session[StudioSession]
  Session --> Store[EditorStore]
  Session --> Runtime[GameWorld and fixed-step clock]
  Session --> Ports[Renderer and persistence ports]
  Store --> Core[Domain model, commands, graph and animation]
  Runtime --> Core
  Pixi[PixiJS adapter] --> Ports
  DB[IndexedDB adapter] --> Ports
  Player[Standalone Canvas2D player] --> Playback[Shared playback controller]
  Session --> Playback
  Playback --> Runtime
```

## Source layout

| Path | Responsibility |
| --- | --- |
| `packages/core/src/commands` | Pure project commands and hierarchy edits |
| `packages/core/src/project`, `scene` | Document types, identity, validation and local transforms |
| `packages/core/src/game`, `logic`, `animation`, `examples` | Game rules, graph format, timeline sampling and built-in projects |
| `packages/editor/src/store`, `documents`, `session`, `viewport` | Undo/redo and subscriptions, document lifecycle, editor and Play coordination, render projection |
| `packages/runtime/src/simulation`, `collision`, `logic`, `world`, `clock`, `playback` | Step calculations, collision detection, interpreter, mutable game-world orchestration, fixed-step clock and shared play transitions |
| `packages/renderer-pixi/src/drawing`, `sprites`, `viewport` | Drawing routines, built-in art, PixiJS lifecycle and canvas interactions |
| `apps/shared/app`, `features`, `persistence`, `standalone`, `playback`, `viewport` | Browser composition, dedicated editor panels, IndexedDB and document format, HTML player, shared input and audio adapters, renderer connection |

Package entry points re-export their public API. Internal modules import their concrete dependencies. Document commands return a new value and structurally share untouched branches. The editor store freezes and publishes the result. Simulation calculations, collision queries and scene projections take explicit inputs. I/O and mutable lifecycle live in the store, sessions, runtime coordinator and browser adapters. Lint checks package imports and rejects common host globals, clocks and unseeded randomness in the designated domain modules.

## State and phase contracts

The store publishes immutable authored snapshots. Scene and Inspector edits go through the same commands. A failing render detaches the renderer and leaves the editor available. Store, document and playback observers receive updates independently. Collapse, visibility and locks live in the editor snapshot alongside selection and never enter the project codec or playback. Visibility suppresses a subtree in edit projection. Locking prevents direct scene property changes and inherited Canvas transforms. Gameplay enablement is an authored command. Browser file reads capture the open document version before awaiting work. The session checks that version before applying an upload. GameWorld owns runtime input, spawned actors and variables. It runs at 120 steps per second, clamps catch-up to eight steps, and uses seeded spawn positions. The editor and HTML player use a shared playback transition function and controller. Both pause on window blur or a hidden tab. Pausing, stopping and restarting clear input. Clock callbacks belong to one run, and stopping or replacing that run invalidates old callbacks.

Each game step processes configured input, movement and spawn behaviors before evaluating collision pairs in stable insertion order. At more than 12 active colliders, a sweep over conservative motion bounds removes impossible pairs and restores authored pair order before narrow-phase testing. Graphs with Set Position nodes use exhaustive pair enumeration because an event can move a participant during the same tick. It applies rules in author order and defers spawns to the end of the step. Prefab parts reuse authored scene components and resolve hierarchy and actor keys locally. The pure instantiation function remaps parent links to instance IDs and composes each pose. The runtime checks the complete spawn batch against the body limit. Pending destruction excludes a participant from later rules. Collision entry includes swept samples. Exit reports previously overlapping pairs that separate or are removed. The world caps active bodies at 512 and actions per tick at 2048.

Logic graphs use typed execution and data ports. Connections across types, missing references and cycles are rejected. Execution flows depth first in edge order, with 1024 node evaluations per tick. Data ports read current state. Continuous behavior configured by On Start, On Key or On Collision remains active until the world restarts. A collision activates behavior from the next step. On Update supplies overrides for its current step. Spawned bodies use their prefab behavior. Graph collision handlers follow authored order across both layer orientations. Node evaluation and action resolution return effects from explicit inputs. GameWorld applies those effects. Participant actions require a collision context. The editor rejects new invalid event-to-action paths. Legacy documents remain editable and display a diagnostic when played until their paths are repaired.

Animation samples local transform and opacity tracks with segment easing. Preview is transient. In playback, animation overrides visual rotation, scale and opacity, and adds authored position offsets to simulated movement. Collision geometry follows the simulated body position and its configured collider. Descendants inherit runtime translation from their parent in addition to their own motion. A collision-time position update translates the subtree immediately. Removing a parent leaves surviving children at their current world position. Exact keyframe timestamps select their value, duplicate timestamps are rejected, and a looping clip wraps after its last instant.

Text components follow the same local and parent transforms as sprites. They render over sprites and resolve bound placeholders from initial variables in Edit mode and runtime variables during play. PixiJS and the standalone player consume the same resolved text.

Both apps share the browser panel implementations for asset management, gameplay configuration, visual logic and animation. React subscribes through `useSyncExternalStore` and Vue uses a `shallowRef`. The PixiJS adapter owns textures and GPU lifecycle. Separate sprite and text layers preserve draw order. The adapter only reorders a child when its index changes. Standalone uses the shared runtime, a Canvas2D renderer, and a separately bundled script.
