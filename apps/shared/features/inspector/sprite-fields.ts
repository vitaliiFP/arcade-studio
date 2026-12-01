import { getEntity } from '@arcade/core';
import type { StudioSession } from '@arcade/editor';
import { element, label, numberInput } from '../../ui/widgets';

export function mountSpriteFields(host: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const fields = element('fieldset', '', 'sprite-fields');
  const width = numberInput(1, 1, 4096);
  const height = numberInput(1, 1, 4096);
  const opacity = numberInput(1, 0, 1);
  const tint = element('input');
  tint.type = 'color';
  fields.append(element('legend', 'Sprite appearance'), label('Sprite width', width), label('Sprite height', height),
    label('Sprite opacity', opacity), label('Sprite tint', tint));
  host.prepend(fields);

  const current = () => {
    const { project, selectedEntityIds } = session.getSnapshot();
    const scene = project.scenes[0];
    const entity = getEntity(scene, selectedEntityIds[0] ?? '');
    return { sceneId: scene.id, entity, sprite: entity?.components[1] };
  };
  let previous: ReturnType<typeof current>['sprite'];
  let previousId: string | undefined;
  const update = () => {
    const { entity, sprite } = current();
    fields.hidden = !sprite;
    fields.disabled = Boolean(entity && session.isLocked(entity.id));
    if (!sprite) { previous = undefined; return; }
    if (previous === sprite && previousId === entity?.id) return;
    width.value = String(sprite.size.x);
    height.value = String(sprite.size.y);
    opacity.value = String(sprite.opacity);
    tint.value = sprite.tint ?? '#ffffff';
    previous = sprite;
    previousId = entity?.id;
  };
  for (const input of [width, height, opacity, tint]) {
    input.onchange = () => {
      const { sceneId, entity, sprite } = current();
      if (!entity || !sprite) return;
      const result = session.dispatch({
        type: 'entity.sprite-style', sceneId, entityId: entity.id,
        size: { x: width.valueAsNumber, y: height.valueAsNumber },
        opacity: opacity.valueAsNumber, tint: tint.value === '#ffffff' ? undefined : tint.value,
      });
      if (!result.ok) { previous = undefined; update(); }
      report(result.ok ? '' : result.message);
    };
  }
  const unsubscribe = session.subscribe(update);
  update();
  return () => { unsubscribe(); fields.remove(); };
}
