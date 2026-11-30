import { defaultText, getEntity, type TextComponent } from '@arcade/core';
import type { StudioSession } from '@arcade/editor';
import { button, collapsible, element, label, numberInput, select } from '../../ui/widgets';

export function mountTextPanel(host: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const { panel, content } = collapsible('Scene text');
  host.append(panel);
  let previous = session.getSnapshot();
  const draw = () => {
    const { project, selectedEntityIds } = session.getSnapshot();
    const scene = project.scenes[0];
    const id = selectedEntityIds[0];
    const entity = id ? getEntity(scene, id) : undefined;
    const outcome = (response: ReturnType<StudioSession['dispatch']>) => report(response.ok ? '' : response.message);
    content.replaceChildren(button('Add text object', () => outcome(session.addText())));
    if (!entity) return;

    const apply = (text?: TextComponent) => outcome(session.dispatch({
      type: 'entity.text', sceneId: scene.id, entityId: entity.id, text,
    }));
    const text = entity.text;
    if (!text) { content.append(button('Add text to selection', () => apply(defaultText))); return; }
    const entry = element('textarea');
    entry.rows = 3;
    entry.maxLength = 240;
    entry.value = text.content;
    const color = element('input');
    color.type = 'color';
    color.value = text.color;
    const fontSize = numberInput(text.fontSize, 6, 192);
    const opacity = numberInput(text.opacity, 0, 1);
    const align = select([['left', 'Left'], ['center', 'Center'], ['right', 'Right']], text.align);
    const variable = select([['', 'Static text'], ...Object.keys(project.game?.variables ?? {}).map((name) => [name, name] as const)], text.variable);
    entry.placeholder = 'Score: {value}';
    content.append(label('Text content', entry), label('Text size', fontSize), label('Text color', color),
      label('Text opacity', opacity), label('Text alignment', align), label('Bind variable', variable),
      element('small', 'Use {value} in the text to show a bound variable.', 'tool-note'),
      button('Apply text', () => apply({
        type: 'text', content: entry.value, fontSize: fontSize.valueAsNumber, color: color.value,
        opacity: opacity.valueAsNumber, align: align.value as TextComponent['align'], variable: variable.value || undefined,
      })), button('Remove text component', () => apply()));
  };
  draw();
  const one = session.subscribe(() => {
    const next = session.getSnapshot();
    const oldId = previous.selectedEntityIds[0];
    const id = next.selectedEntityIds[0];
    const oldText = oldId ? getEntity(previous.project.scenes[0], oldId)?.text : undefined;
    const text = id ? getEntity(next.project.scenes[0], id)?.text : undefined;
    if (next.project.id !== previous.project.id || oldId !== id || oldText !== text ||
        next.project.game?.variables !== previous.project.game?.variables) draw();
    previous = next;
  });
  const two = session.playback?.subscribe(() => { panel.hidden = session.playback?.editing === false; });
  return () => { one(); two?.(); panel.remove(); };
}
