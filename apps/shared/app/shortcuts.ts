import type { StudioSession } from '@arcade/editor';

export function shortcuts(session: StudioSession, event: KeyboardEvent) {
  if (event.target instanceof HTMLElement && (event.target.closest('input, textarea, select') || event.target.isContentEditable)) return;
  if (event.key === 'Delete' || event.key === 'Backspace') {
    const { selectedEntityIds, project } = session.getSnapshot();
    const entityId = selectedEntityIds[0];
    if (entityId && session.playback?.editing !== false) {
      event.preventDefault();
      session.dispatch({ type: 'entity.delete', sceneId: project.entrySceneId, entityId });
    }
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) session.redo();
    else session.undo();
  }
}
