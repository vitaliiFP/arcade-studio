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
  Player[Standalone Canvas2D player] --> Runtime
```

The store publishes immutable authored snapshots. Scene and Inspector edits go through the same commands. GameWorld owns runtime input, spawned actors and variables. It runs at 120 steps per second, clamps catch-up to eight steps, and uses seeded spawn positions. The browser adapter pauses a hidden tab. Pausing, stopping and restarting clear input.

Each game step processes configured input, movement and spawn behaviors before evaluating collision pairs in stable insertion order. At more than 12 active colliders, a sweep over conservative motion bounds removes impossible pairs and restores authored pair order before narrow-phase testing. Graphs with Set Position nodes use exhaustive pair enumeration because an event can move a participant during the same tick. It applies rules in author order and defers spawns to the end of the step. Pending destruction excludes a participant from later rules. Collision entry includes swept samples. Exit reports previously overlapping pairs that separate or are removed. The world caps active bodies at 512 and actions per tick at 2048.

Logic graphs use typed execution and data ports. Connections across types, missing references and cycles are rejected. Execution flows depth first in edge order, with 1024 node evaluations per tick. Data ports read current state. The Space Shooter graph is generated from its authored built-in behaviors and can be edited and run in either app.

Animation samples local transform and opacity tracks with segment easing. Preview is transient. In playback, animation overrides visual rotation, scale and opacity, and adds authored position offsets to simulated movement. Collision geometry follows the simulated body position and its configured collider. Exact keyframe timestamps select their value, duplicate timestamps are rejected, and a looping clip wraps after its last instant.

Text components follow the same local and parent transforms as sprites. They render over sprites and resolve bound placeholders from initial variables in Edit mode and runtime variables during play. PixiJS and the standalone player consume the same resolved text.

Both apps share the browser panel implementations for asset management, gameplay configuration, visual logic and animation. React subscribes through `useSyncExternalStore` and Vue uses a `shallowRef`. The PixiJS adapter owns textures and GPU lifecycle. Standalone uses the shared runtime, a Canvas2D renderer, and a separately bundled script.
