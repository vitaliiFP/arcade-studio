import { getEntity } from '@arcade/core';
import type { CommandResult, StudioSession } from '@arcade/editor';
import { button, collapsible, element, label, select } from '../../ui/widgets';

export function mountEntityActions(host: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const hierarchy = collapsible('Entity actions');
  host.append(hierarchy.panel);
  const displayResult = (result: CommandResult) => report(result.ok ? '' : result.message);
  const drawHierarchy = () => {
    const { project, selectedEntityIds } = session.getSnapshot();
    const scene = project.scenes[0];
    const id = selectedEntityIds[0];
    const entity = id && getEntity(scene, id);
    hierarchy.content.replaceChildren();
    if (!entity) { hierarchy.content.append(element('p', 'Select an entity first.', 'tool-note')); return; }
    const parent = Object.values(scene.entities).find(({ childrenIds }) => childrenIds.includes(entity.id));
    const parentPicker = select([['', 'Scene root'], ...Object.values(scene.entities).filter(({ id }) => id !== entity.id)
      .map(({ id, name }) => [id, name] as const)], parent?.id);
    parentPicker.onchange = () => displayResult(session.dispatch({ type: 'entity.reparent', sceneId: scene.id, entityId: entity.id, parentId: parentPicker.value || null }));
    const reorder = (offset: -1 | 1) => displayResult(session.dispatch({ type: 'entity.reorder', sceneId: scene.id, entityId: entity.id, offset }));
    hierarchy.content.append(button('Duplicate entity', () => displayResult(session.duplicate(entity.id))),
      button('Delete entity', () => displayResult(session.dispatch({ type: 'entity.delete', sceneId: scene.id, entityId: entity.id }))),
      button('Move earlier', () => reorder(-1)), button('Move later', () => reorder(1)), label('Parent', parentPicker));
  };

  let previous = session.getSnapshot();
  const update = () => {
    hierarchy.panel.hidden = session.playback?.editing === false;
    const next = session.getSnapshot();
    if (next.project.scenes[0] !== previous.project.scenes[0] || next.selectedEntityIds[0] !== previous.selectedEntityIds[0]) drawHierarchy();
    previous = next;
  };
  const stopStore = session.subscribe(update);
  const stopPlayback = session.playback?.subscribe(update);
  drawHierarchy();
  return () => { stopStore(); stopPlayback?.(); hierarchy.panel.remove(); };
}
