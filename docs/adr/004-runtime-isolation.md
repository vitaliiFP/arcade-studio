# ADR 004 · Separate authored scene and game world

**Status** · Implemented. Pending explicit owner acceptance.

## Context and decision

Initialize a mutable runtime world from the authored snapshot. Route editor preview and standalone playback through the shared state machine. Disable document mutations and switching in Play, Pause and Finished. Avoid sharing mutable physics or gameplay data with the editor.

## Consequences and validation

Pausing, stopping and restarting clear input. Restart recreates the world from the snapshot. Stop restores the edit projection. Manual clock tests, actor lifecycle contracts and React/Vue Play/Stop scenarios cover isolation.
