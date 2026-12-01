import { capturePrefabParts } from '@arcade/core';
import type { Action, CollisionRule, GameDefinition, Prefab } from '@arcade/core';
import type { StudioSession } from '@arcade/editor';
import { actionFields, actorFields, Fields, layersOf, optionIds, ruleLayers, valueFields } from './fields';
import { button, collapsible, element } from '../../ui/widgets';

const sections = [
  ['actors', 'Actors'], ['prefabs', 'Prefabs'], ['variables', 'Variables'],
  ['collisions', 'Collision rules'], ['settings', 'Game settings'],
] as const;
type Section = (typeof sections)[number][0];

const blankGame: GameDefinition = { seed: 1, actors: {}, prefabs: {}, variables: {}, collisions: [] };

function without<T>(collection: Readonly<Record<string, T>>, id: string) {
  return Object.fromEntries(Object.entries(collection).filter(([key]) => key !== id));
}

export function mountGamePanel(host: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const { panel, content } = collapsible('Game configuration');
  const dialog = element('dialog', '', 'logic-dialog gameplay-dialog');
  dialog.setAttribute('aria-label', 'Gameplay editor');
  const header = element('header', '', 'logic-heading');
  const body = element('div', '', 'logic-body');
  const message = element('p', '', 'error');
  message.setAttribute('role', 'alert');
  const footer = element('footer', '', 'game-footer');
  const close = () => dialog.close();
  header.append(element('h2', 'Gameplay editor'), button('Close gameplay editor', close));
  dialog.append(header, body, footer);

  let game = blankGame;
  let section: Section = 'actors';
  let readCurrent = () => {};
  let actorId = '';
  let prefabId = '';
  let variableId = '';
  let ruleIndex = 0;
  const warn = (reason: string) => { message.textContent = reason; };
  const save = () => {
    readCurrent();
    const result = session.dispatch({ type: 'game.update', game });
    if (!result.ok) { warn(result.message); return; }
    report('');
    close();
  };
  footer.append(message, button('Apply gameplay', save));
  content.append(button('Open gameplay editor', () => {
    const { project, selectedEntityIds } = session.getSnapshot();
    game = project.game ?? blankGame;
    section = 'actors';
    actorId = selectedEntityIds[0] ?? Object.keys(project.scenes[0].entities)[0] ?? '';
    prefabId = Object.keys(game.prefabs)[0] ?? '';
    variableId = Object.keys(game.variables)[0] ?? '';
    ruleIndex = 0;
    warn('');
    draw();
    dialog.showModal();
  }));
  host.append(panel, dialog);

  const move = <T,>(items: readonly T[], from: number, offset: -1 | 1) => {
    const result = [...items];
    const to = from + offset;
    if (to < 0 || to >= result.length) return result;
    [result[from], result[to]] = [result[to]!, result[from]!];
    return result;
  };

  function draw() {
    readCurrent = () => {};
    body.replaceChildren();
    const { project } = session.getSnapshot();
    const main = new Fields(body);
    const navigation = main.choice('Gameplay section', sections, section);
    navigation.control.onchange = () => { readCurrent(); section = navigation.read(); draw(); };
    const content = element('div', '', 'game-fields');
    body.append(content);
    const fields = new Fields(content);
    const prefabs = Object.keys(game.prefabs);

    const addNamed = (caption: string, exists: (id: string) => boolean, add: (id: string) => void) => {
      const controls = element('div', '', 'game-controls');
      const id = new Fields(controls).text(caption + ' ID', '');
      controls.append(button('Add ' + caption.toLowerCase(), () => {
        const value = id();
        if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(value)) { warn('Use a stable ID with letters, numbers, hyphens or underscores.'); return; }
        if (exists(value)) { warn('An item already uses this ID.'); return; }
        readCurrent();
        add(value);
        warn('');
        draw();
      }));
      content.append(controls);
    };

    if (section === 'actors') {
      const actors = Object.values(project.scenes[0].entities).map(({ id, name }) => [id, name] as const);
      if (!actors.length) { content.append(element('p', 'Add a scene entity to configure its behavior.')); return; }
      if (!actors.some(([id]) => id === actorId)) actorId = actors[0]![0];
      const picked = fields.choice('Actor entity', actors, actorId);
      picked.control.onchange = () => { readCurrent(); actorId = picked.read(); draw(); };
      const existing = Object.hasOwn(game.actors, actorId) ? game.actors[actorId] : undefined;
      if (!existing) {
        content.append(button('Add actor behavior', () => { game = { ...game, actors: { ...game.actors, [actorId]: {} } }; draw(); }));
        return;
      }
      const edit = actorFields(fields, existing, prefabs);
      readCurrent = () => { game = { ...game, actors: { ...game.actors, [actorId]: edit() } }; };
      content.append(button('Remove actor behavior', () => {
        game = { ...game, actors: without(game.actors, actorId) };
        draw();
      }));
      return;
    }

    if (section === 'prefabs') {
      if (project.assets.length) addNamed('Prefab', (id) => Object.hasOwn(game.prefabs, id), (id) => {
        const prefab: Prefab = { actor: {}, sprite: { type: 'sprite', assetId: project.assets[0]!, opacity: 1, size: { x: 32, y: 32 } } };
        game = { ...game, prefabs: { ...game.prefabs, [id]: prefab } };
        prefabId = id;
      });
      if (!prefabs.length) return;
      if (!Object.hasOwn(game.prefabs, prefabId)) prefabId = prefabs[0]!;
      const pick = fields.choice('Prefab to edit', optionIds(prefabs), prefabId);
      pick.control.onchange = () => { readCurrent(); prefabId = pick.read(); draw(); };
      const current = game.prefabs[prefabId]!;
      const assets = project.assets.map((id) => [id, project.images?.[id]?.name ?? id] as const);
      const sprite = fields.group('Prefab sprite');
      const assetId = sprite.choice('Sprite asset', assets, current.sprite.assetId).read;
      const opacity = sprite.number('Sprite opacity', current.sprite.opacity);
      const size = sprite.point('Sprite size', current.sprite.size);
      const actor = actorFields(fields, current.actor, prefabs);
      readCurrent = () => {
        game = { ...game, prefabs: {
          ...game.prefabs, [prefabId]: { ...current, sprite: { ...current.sprite, assetId: assetId(), opacity: opacity(), size: size() }, actor: actor() },
        } };
      };
      const scene = project.scenes[0];
      const roots = Object.values(scene.entities).map(({ id, name }) => [id, name] as const);
      if (roots.length) {
        const source = fields.choice('Prefab branch source', roots, session.getSnapshot().selectedEntityIds[0] ?? roots[0]![0]).read;
        content.append(button('Copy scene branch into prefab', () => {
          readCurrent();
          const parts = capturePrefabParts(scene, source(), game.actors);
          game = { ...game, prefabs: { ...game.prefabs, [prefabId]: { ...game.prefabs[prefabId]!, parts } } };
          draw();
        }));
      }
      if (current.parts) {
        content.append(element('p', `${Object.keys(current.parts.entities).length} prefab parts`), button('Clear prefab parts', () => {
          readCurrent();
          game = { ...game, prefabs: { ...game.prefabs, [prefabId]: { ...game.prefabs[prefabId]!, parts: undefined } } };
          draw();
        }));
      }
      content.append(button('Remove prefab', () => { game = { ...game, prefabs: without(game.prefabs, prefabId) }; prefabId = ''; draw(); }));
      return;
    }

    if (section === 'variables') {
      addNamed('Variable', (id) => Object.hasOwn(game.variables, id), (id) => {
        game = { ...game, variables: { ...game.variables, [id]: 0 } };
        variableId = id;
      });
      const ids = Object.keys(game.variables);
      if (!ids.length) return;
      if (!Object.hasOwn(game.variables, variableId)) variableId = ids[0]!;
      const pick = fields.choice('Variable to edit', optionIds(ids), variableId);
      pick.control.onchange = () => { readCurrent(); variableId = pick.read(); draw(); };
      const readValue = valueFields(fields, game.variables[variableId]!);
      readCurrent = () => { game = { ...game, variables: { ...game.variables, [variableId]: readValue() } }; };
      content.append(button('Remove variable', () => {
        game = { ...game, variables: without(game.variables, variableId), hud: game.hud === variableId ? undefined : game.hud };
        variableId = '';
        draw();
      }));
      return;
    }

    if (section === 'settings') {
      const seed = fields.number('Random seed', game.seed);
      const hud = fields.choice('HUD variable', [['', 'None'], ...optionIds(Object.keys(game.variables))], game.hud ?? '').read;
      readCurrent = () => { game = { ...game, seed: seed(), hud: hud() || undefined }; };
      return;
    }

    const layers = layersOf(game);
    const addRule = button('Add collision rule', () => {
      readCurrent();
      game = { ...game, collisions: [...game.collisions, { layers: [layers[0]!, layers[1] ?? layers[0]!], actions: [] }] };
      ruleIndex = game.collisions.length - 1;
      draw();
    });
    addRule.disabled = !layers.length;
    content.append(addRule);
    if (!layers.length) content.append(element('p', 'Define a collider layer before adding rules.', 'tool-note'));
    if (!game.collisions.length) return;
    ruleIndex = Math.min(ruleIndex, game.collisions.length - 1);
    const options = game.collisions.map(({ layers }, index) => [String(index), `${index + 1}. ${layers.join(' / ')}`] as const);
    const picked = fields.choice('Collision rule', options, String(ruleIndex));
    picked.control.onchange = () => { readCurrent(); ruleIndex = Number(picked.read()); draw(); };
    const current = game.collisions[ruleIndex]!;
    const layerFields = ruleLayers(fields, current.layers, layers);
    const setRule = (rule: CollisionRule) => {
      game = { ...game, collisions: game.collisions.map((value, index) => index === ruleIndex ? rule : value) };
    };
    const arrange = (offset: -1 | 1) => {
      const control = button(offset < 0 ? 'Move rule earlier' : 'Move rule later', () => {
        readCurrent();
        game = { ...game, collisions: move(game.collisions, ruleIndex, offset) };
        ruleIndex += offset;
        draw();
      });
      control.disabled = ruleIndex + offset < 0 || ruleIndex + offset >= game.collisions.length;
      return control;
    };
    const rules = element('div', '', 'game-controls');
    rules.append(arrange(-1), arrange(1), button('Remove rule', () => {
      game = { ...game, collisions: game.collisions.filter((_, index) => index !== ruleIndex) };
      draw();
    }));
    content.append(rules);
    const readers = current.actions.map((action, index) => {
      const group = fields.group(`Action ${index + 1}`);
      const read = actionFields(group, action, game);
      const controls = element('div', '', 'game-controls');
      const changeActions = (update: (actions: readonly Action[]) => readonly Action[]) => {
        readCurrent();
        const rule = game.collisions[ruleIndex]!;
        setRule({ ...rule, actions: update(rule.actions) });
        draw();
      };
      const earlier = button('Move action earlier', () => changeActions((actions) => move(actions, index, -1)));
      const later = button('Move action later', () => changeActions((actions) => move(actions, index, 1)));
      earlier.disabled = index === 0;
      later.disabled = index === current.actions.length - 1;
      controls.append(earlier, later, button('Remove action', () => changeActions((actions) => actions.filter((_, at) => at !== index))));
      group.host.append(controls);
      return read;
    });
    readCurrent = () => setRule({ layers: layerFields(), actions: readers.map((read) => read()) });
    const newAction = button('Add action', () => {
      readCurrent();
      const rule = game.collisions[ruleIndex]!;
      setRule({ ...rule, actions: [...rule.actions, { type: 'finish' }] });
      draw();
    });
    newAction.disabled = readers.length >= 32;
    content.append(newAction);
  }

  const stop = session.playback?.subscribe(() => {
    panel.hidden = session.playback?.editing === false;
    if (panel.hidden && dialog.open) close();
  });
  return () => { stop?.(); panel.remove(); dialog.remove(); };
}
