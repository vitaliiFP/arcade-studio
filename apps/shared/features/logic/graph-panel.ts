import { graphFromGame, registry, type LogicGraph, type LogicNode, type NodeType } from '@arcade/core';
import type { StudioSession } from '@arcade/editor';
import {
  actionFields, Fields, keyOptions, layersOf, movementDefault, movementFields, optionIds,
  ruleLayers, shootingDefault, shootingFields, spawnDefault, spawnFields,
} from '../gameplay/fields';
import { button, collapsible, element, label, select } from '../../ui/widgets';

const empty: LogicGraph = { nodes: [], edges: [] };

export function mountLogic(host: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const { panel, content } = collapsible('Visual logic');
  host.append(panel);
  const dialog = element('dialog', '', 'logic-dialog');
  const dialogHeader = element('header', '', 'logic-heading');
  dialogHeader.append(element('h2', 'Visual logic'), button('Close logic editor', () => dialog.close()));
  const body = element('div', '', 'logic-body');
  dialog.append(dialogHeader, body);
  host.append(dialog);

  const updateGraph = (graph: LogicGraph | undefined) => {
    const result = session.dispatch({ type: 'graph.update', graph });
    report(result.ok ? '' : result.message);
    if (!result.ok) {
      const warning = body.querySelector('[data-logic-message]');
      if (warning) warning.textContent = result.message;
    }
    return result.ok;
  };
  let previous: LogicGraph | undefined;
  let selectedId = '';
  const draw = () => {
    const { project } = session.getSnapshot();
    const { game } = project;
    const graph = project.logic ?? empty;
    previous = project.logic;
    const banner = element('p', project.logic ? 'Graph drives playback. Collider and prefab definitions come from the project.' : 'Built-in game rules drive playback.', 'tool-note');
    const controls = element('div', '', 'logic-controls');
    if (game) controls.append(button('Create graph from gameplay', () => updateGraph(graphFromGame(game))));
    if (!project.logic) controls.append(button('Create blank graph', () => updateGraph(empty)));
    else controls.append(button('Use built-in gameplay', () => updateGraph(undefined)));
    const message = element('p', '', 'error');
    message.dataset.logicMessage = '';
    message.setAttribute('aria-live', 'polite');
    body.replaceChildren(banner, controls, message);
    if (!project.logic || !game) return;

    const map = element('div', '', 'logic-map');
    const connected = new Map(graph.nodes.map((node) => [node.id, 0]));
    for (let pass = 0; pass < graph.nodes.length; pass++) {
      let changed = false;
      for (const edge of graph.edges) {
        const level = (connected.get(edge.sourceNodeId) ?? 0) + 1;
        if (level > (connected.get(edge.targetNodeId) ?? 0)) { connected.set(edge.targetNodeId, level); changed = true; }
      }
      if (!changed) break;
    }
    const columns = new Map<number, HTMLElement>();
    const cards = new Map<string, HTMLButtonElement>();
    for (const node of graph.nodes) {
      const columnIndex = connected.get(node.id) ?? 0;
      let column = columns.get(columnIndex);
      if (!column) { column = element('div', '', 'logic-column'); columns.set(columnIndex, column); }
      const card = button(node.type, () => { selectedId = node.id; draw(); });
      card.className = 'logic-card';
      card.setAttribute('aria-pressed', String(node.id === selectedId));
      card.append(element('small', node.id), element('small', 'actor' in node ? node.actor : node.type === 'on-collision' ? node.layers.join(' / ') : node.type === 'action' ? node.action.type : ''));
      column.append(card);
      cards.set(node.id, card);
    }
    const canvas = element('div', '', 'logic-canvas');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('logic-wires');
    svg.setAttribute('aria-hidden', 'true');
    canvas.append(svg);
    for (const [, column] of [...columns.entries()].sort(([first], [second]) => first - second)) canvas.append(column);
    map.append(canvas);
    body.append(map);
    if (dialog.open) requestAnimationFrame(() => {
      if (!canvas.isConnected) return;
      const bounds = canvas.getBoundingClientRect();
      for (const edge of graph.edges) {
        const from = cards.get(edge.sourceNodeId)?.getBoundingClientRect();
        const to = cards.get(edge.targetNodeId)?.getBoundingClientRect();
        if (!from || !to) continue;
        const x1 = from.right - bounds.left;
        const y1 = from.top + from.height / 2 - bounds.top;
        const x2 = to.left - bounds.left;
        const y2 = to.top + to.height / 2 - bounds.top;
        const line = document.createElementNS(svg.namespaceURI, 'path');
        const c = Math.max(22, (x2 - x1) / 2);
        line.setAttribute('d', `M${x1} ${y1} C${x1 + c} ${y1} ${x2 - c} ${y2} ${x2} ${y2}`);
        svg.append(line);
      }
    });

    const edits = element('div', '', 'logic-edits');
    body.append(edits);
    const kinds = Object.keys(registry).map((type) => [type, type] as const);
    const picker = select(kinds, 'on-start');
    const actor = session.getSnapshot().selectedEntityIds[0] ?? Object.keys(project.scenes[0].entities)[0] ?? '';
    const prefabs = Object.keys(game.prefabs);
    const prefab = prefabs[0] ?? '';
    const availableActor = game.actors[actor];
    const layers = layersOf(game);
    const actorOptions = Object.values(project.scenes[0].entities).map(({ id, name }) => [id, name] as const);
    const booleanVariables = Object.keys(game.variables).filter((id) => typeof game.variables[id] === 'boolean');
    const nodeDefaults = (type: NodeType): LogicNode => {
      const id = crypto.randomUUID();
      switch (type) {
        case 'on-start':
        case 'on-update':
        case 'if': return { id, type };
        case 'on-key': return { id, type, key: 'Space' };
        case 'on-collision': return { id, type, layers: game.collisions[0]?.layers ?? [layers[0] ?? '', layers[1] ?? layers[0] ?? ''] };
        case 'move': return { id, type, actor, options: availableActor?.movement ?? movementDefault };
        case 'shoot': return { id, type, actor, options: availableActor?.shooting ?? shootingDefault(prefab) };
        case 'timed-spawn': return { id, type, actor, options: availableActor?.spawn ?? spawnDefault(prefab) };
        case 'action': return { id, type, action: { type: 'finish' } };
        case 'get-position': return { id, type, actor };
        case 'set-position': return { id, type, actor, fallback: { x: 100, y: 100 } };
        case 'variable': return { id, type, variable: booleanVariables[0] ?? '' };
      }
    };
    const fields = element('div', '', 'game-fields');
    const selected = graph.nodes.find(({ id }) => id === selectedId);
    let readNode: () => LogicNode;
    const configure = (node: LogicNode) => {
      fields.replaceChildren();
      const form = new Fields(fields);
      const actor = 'actor' in node ? form.choice('Target entity', actorOptions, node.actor).read : () => '';
      switch (node.type) {
        case 'on-key': {
          const key = form.choice('Node key', keyOptions, node.key).read;
          readNode = () => ({ ...node, key: key() });
          break;
        }
        case 'on-collision': {
          const read = ruleLayers(form, node.layers, layers);
          readNode = () => ({ ...node, layers: read() });
          break;
        }
        case 'move': {
          const read = movementFields(form, node.options, 'Node movement speed');
          readNode = () => ({ ...node, actor: actor(), options: read() });
          break;
        }
        case 'shoot': {
          const read = shootingFields(form, node.options, prefabs, 'Node shot cooldown');
          readNode = () => ({ ...node, actor: actor(), options: read() });
          break;
        }
        case 'timed-spawn': {
          const read = spawnFields(form, node.options, prefabs, 'Node spawn interval');
          readNode = () => ({ ...node, actor: actor(), options: read() });
          break;
        }
        case 'action': {
          const read = actionFields(form, node.action, game, 'Node variable increment');
          readNode = () => ({ ...node, action: read() });
          break;
        }
        case 'get-position': readNode = () => ({ ...node, actor: actor() }); break;
        case 'set-position': {
          const fallback = form.point('Fallback position', node.fallback);
          readNode = () => ({ ...node, actor: actor(), fallback: fallback() });
          break;
        }
        case 'variable': {
          const variable = form.choice('Boolean variable', optionIds(booleanVariables), node.variable).read;
          readNode = () => ({ ...node, variable: variable() });
          break;
        }
        default: readNode = () => node;
      }
    };
    configure(selected ?? nodeDefaults('on-start'));
    if (selected) picker.value = selected.type;
    picker.onchange = () => {
      selectedId = '';
      const remove = form.querySelector('[data-remove-node]');
      remove?.remove();
      configure(nodeDefaults(picker.value as NodeType));
    };
    const form = element('section');
    form.append(element('h3', 'Node'), label('Node type', picker), fields, button('Apply node', () => {
      const data = readNode();
      const target = selectedId;
      selectedId = data.id;
      const nodes = target ? graph.nodes.map((node) => node.id === target ? data : node) : [...graph.nodes, data];
      if (!updateGraph({ ...graph, nodes })) selectedId = target;
    }), button('New node', () => { selectedId = ''; draw(); }));
    if (selected) {
      const remove = button('Remove node', () => {
        selectedId = '';
        updateGraph({
          nodes: graph.nodes.filter(({ id }) => id !== selected.id),
          edges: graph.edges.filter(({ sourceNodeId, targetNodeId }) => ![sourceNodeId, targetNodeId].includes(selected.id)),
        });
      });
      remove.dataset.removeNode = '';
      form.append(remove);
    }
    edits.append(form);

    const connections = element('section');
    connections.append(element('h3', 'Connections'));
    const outputs = graph.nodes.flatMap((node) => Object.entries(registry[node.type].output).map(([port, type]) => [`${node.id}/${port}`, `${node.type} · ${node.id} · ${port} (${type})`] as const));
    const inputs = graph.nodes.flatMap((node) => Object.entries(registry[node.type].input).map(([port, type]) => [`${node.id}/${port}`, `${node.type} · ${node.id} · ${port} (${type})`] as const));
    const source = select(outputs);
    const target = select(inputs);
    const connect = button('Connect ports', () => {
      const [sourceNodeId, sourcePortId] = source.value.split('/');
      const [targetNodeId, targetPortId] = target.value.split('/');
      if (sourceNodeId && sourcePortId && targetNodeId && targetPortId) updateGraph({
        ...graph, edges: [...graph.edges, { id: crypto.randomUUID(), sourceNodeId, sourcePortId, targetNodeId, targetPortId }],
      });
    });
    connect.disabled = !outputs.length || !inputs.length;
    connections.append(label('Output port', source), label('Input port', target), connect);
    const list = element('ul', '', 'edge-list');
    for (const edge of graph.edges) {
      const line = element('li', `${edge.sourceNodeId}.${edge.sourcePortId} → ${edge.targetNodeId}.${edge.targetPortId} `);
      line.append(button('Disconnect', () => updateGraph({ ...graph, edges: graph.edges.filter(({ id }) => id !== edge.id) })));
      list.append(line);
    }
    connections.append(list);
    edits.append(connections);
  };
  content.append(button('Open logic editor', () => { dialog.showModal(); draw(); }));
  const update = () => {
    const editing = session.playback?.editing !== false;
    panel.hidden = !editing;
    if (!editing && dialog.open) dialog.close();
    if (dialog.open && session.getSnapshot().project.logic !== previous) draw();
  };
  const one = session.subscribe(update);
  const two = session.playback?.subscribe(update);
  return () => { one(); two?.(); dialog.remove(); panel.remove(); };
}
