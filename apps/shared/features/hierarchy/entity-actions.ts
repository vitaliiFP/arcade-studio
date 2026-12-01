import { getEntity } from '@arcade/core';
import type { CommandResult, StudioSession } from '@arcade/editor';
import { button, collapsible, element, label, select } from '../../ui/widgets';

export function mountEntityActions(host: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const hierarchy = collapsible('Entity actions');
  host.append(hierarchy.panel);
  const displayResult = (result: CommandResult) => report(result.ok ? '' : result.message);
  const drawHierarchy = () => {
    const { project, selectedEntityIds, entityView } = session.getSnapshot();
    const scene = project.scenes[0];
    const id = selectedEntityIds[0];
    const entity = id && getEntity(scene, id);
    const focused = document.activeElement instanceof HTMLElement && hierarchy.content.contains(document.activeElement)
      ? document.activeElement.dataset.focusKey : undefined;
    hierarchy.content.replaceChildren();
    const control = <T extends HTMLElement>(node: T, key: string) => { node.dataset.focusKey = key; return node; };
    if (!entity) { hierarchy.content.append(element('p', 'Select an entity first.', 'tool-note')); return; }
    const parent = Object.values(scene.entities).find(({ childrenIds }) => childrenIds.includes(entity.id));
    const parentPicker = select([['', 'Scene root'], ...Object.values(scene.entities).filter(({ id }) => id !== entity.id)
      .map(({ id, name }) => [id, name] as const)], parent?.id);
    parentPicker.onchange = () => displayResult(session.dispatch({ type: 'entity.reparent', sceneId: scene.id, entityId: entity.id, parentId: parentPicker.value || null }));
    const reorder = (offset: -1 | 1) => displayResult(session.dispatch({ type: 'entity.reorder', sceneId: scene.id, entityId: entity.id, offset }));
    const flag = (name: 'hidden' | 'locked', title: string) => {
      const node = control(button(title, () => displayResult(session.toggleEntityView(entity.id, name))), name);
      node.setAttribute('aria-pressed', String(entityView[name].includes(entity.id)));
      return node;
    };
    const enabled = control(element('input'), 'enabled');
    enabled.type = 'checkbox';
    enabled.checked = entity.enabled;
    enabled.onchange = () => {
      const result = session.dispatch({ type: 'entity.enabled', sceneId: scene.id, entityId: entity.id, enabled: enabled.checked });
      if (!result.ok) enabled.checked = entity.enabled;
      displayResult(result);
    };
    const edits = element('fieldset');
    edits.disabled = session.isLocked(entity.id);
    edits.append(label('Enabled in game', enabled),
      control(button('Duplicate entity', () => displayResult(session.duplicate(entity.id))), 'duplicate'),
      control(button('Delete entity', () => displayResult(session.dispatch({ type: 'entity.delete', sceneId: scene.id, entityId: entity.id }))), 'delete'),
      control(button('Move earlier', () => reorder(-1)), 'earlier'), control(button('Move later', () => reorder(1)), 'later'),
      label('Parent', control(parentPicker, 'parent')));
    const visibility = flag('hidden', 'Hide in editor');
    const lock = flag('locked', 'Lock in editor');
    hierarchy.content.append(visibility, lock, edits);
    if (focused) hierarchy.content.querySelector<HTMLElement>(`[data-focus-key="${focused}"]`)?.focus();
  };

  let previous = session.getSnapshot();
  const update = () => {
    hierarchy.panel.hidden = session.playback?.editing === false;
    const next = session.getSnapshot();
    if (next.project.scenes[0] !== previous.project.scenes[0] || next.selectedEntityIds[0] !== previous.selectedEntityIds[0] ||
        next.entityView !== previous.entityView) drawHierarchy();
    previous = next;
  };
  const stopStore = session.subscribe(update);
  const stopPlayback = session.playback?.subscribe(update);
  drawHierarchy();
  return () => { stopStore(); stopPlayback?.(); hierarchy.panel.remove(); };
}
