import { gameKeys, type Action, type Actor, type Key } from '../game/rules';
import { DomainError } from '../project/error';
import type { Project } from '../project/model';
import { getEntity } from '../scene/model';
import type { Vector2 } from '../scene/transform';

export type LogicNode = { readonly id: string } & (
  | { readonly type: 'on-start' | 'on-update' }
  | { readonly type: 'on-key'; readonly key: Key }
  | { readonly type: 'on-collision'; readonly layers: readonly [string, string] }
  | { readonly type: 'move'; readonly actor: string; readonly options: NonNullable<Actor['movement']> }
  | { readonly type: 'shoot'; readonly actor: string; readonly options: NonNullable<Actor['shooting']> }
  | { readonly type: 'timed-spawn'; readonly actor: string; readonly options: NonNullable<Actor['spawn']> }
  | { readonly type: 'action'; readonly action: Action }
  | { readonly type: 'get-position'; readonly actor: string }
  | { readonly type: 'variable'; readonly variable: string }
  | { readonly type: 'if' }
  | { readonly type: 'set-position'; readonly actor: string; readonly fallback: Vector2 }
);
export type NodeType = LogicNode['type'];
export type PortType = 'execution' | 'vector' | 'boolean';
export type Port = Readonly<Record<string, PortType>>;

const out: Port = { next: 'execution' };
const input: Port = { in: 'execution' };
export const registry: Readonly<Record<NodeType, { input: Port; output: Port }>> = {
  'on-start': { input: {}, output: out },
  'on-update': { input: {}, output: out },
  'on-key': { input: {}, output: out },
  'on-collision': { input: {}, output: out },
  move: { input, output: out },
  shoot: { input, output: out },
  'timed-spawn': { input, output: out },
  action: { input, output: out },
  'get-position': { input: {}, output: { position: 'vector' } },
  variable: { input: {}, output: { value: 'boolean' } },
  if: { input: { ...input, condition: 'boolean' }, output: { yes: 'execution', no: 'execution' } },
  'set-position': { input: { ...input, position: 'vector' }, output: out },
};

export interface LogicEdge {
  readonly id: string;
  readonly sourceNodeId: string;
  readonly sourcePortId: string;
  readonly targetNodeId: string;
  readonly targetPortId: string;
}
export interface LogicGraph {
  readonly nodes: readonly LogicNode[];
  readonly edges: readonly LogicEdge[];
}

export function assertGraph(project: Project) {
  const graph = project.logic;
  if (!graph) return;
  const fail = (message: string): never => { throw new DomainError('invalid-graph', message); };
  if (graph.nodes.length > 160 || graph.edges.length > 500) fail('Logic graph exceeds its size limits.');
  if (!project.game) fail('Set up a game definition before adding a logic graph.');
  const game = project.game!;
  const nodes = new Map<string, LogicNode>();
  const layers = new Set([...Object.values(game.actors), ...Object.values(game.prefabs).map(({ actor }) => actor)].map(({ collider }) => collider?.layer));
  const validId = (id: string) => /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(id);
  const finite = (value: number, min: number, max: number) => Number.isFinite(value) && min <= value && value <= max;
  const vector = (value: Vector2, min = -8192, max = 8192) => finite(value.x, min, max) && finite(value.y, min, max);
  const prefabExists = (id: string) => Object.hasOwn(game.prefabs, id);
  for (const node of graph.nodes) {
    const reject = (reason: string): never => fail(`Node ${node.id}: ${reason}`);
    if (!validId(node.id) || nodes.has(node.id) || !Object.hasOwn(registry, node.type)) reject('invalid or duplicate node.');
    nodes.set(node.id, node);
    if ('actor' in node && !getEntity(project.scenes[0], node.actor)) reject('entity does not exist.');
    switch (node.type) {
      case 'on-key': if (!gameKeys.includes(node.key)) reject('unsupported key.'); break;
      case 'on-collision': if (node.layers.length !== 2 || !node.layers.every((layer) => layers.has(layer))) reject('unknown collision layer.'); break;
      case 'variable': if (typeof game.variables[node.variable] !== 'boolean') reject('boolean variable required.'); break;
      case 'move': if (!finite(node.options.speed, 0, 1200) || node.options.keys.length !== 4 ||
        !node.options.keys.every((key) => gameKeys.includes(key)) || typeof node.options.bounds !== 'boolean') reject('invalid movement options.'); break;
      case 'set-position': if (!vector(node.fallback)) reject('invalid position.'); break;
      case 'shoot': if (!gameKeys.includes(node.options.key) || !prefabExists(node.options.prefab) ||
        !finite(node.options.cooldown, .05, 60) || !vector(node.options.offset) || !vector(node.options.velocity, -1200, 1200)) reject('invalid shoot options.'); break;
      case 'timed-spawn': if (!prefabExists(node.options.prefab) || !finite(node.options.interval, .05, 600) ||
        !vector(node.options.min) || !vector(node.options.max) || !vector(node.options.velocity, -1200, 1200) ||
        node.options.min.x > node.options.max.x || node.options.min.y > node.options.max.y) reject('invalid spawn options.'); break;
      case 'action': {
        const { action } = node;
        if (action.type === 'add' && (typeof game.variables[action.variable] !== 'number' || !Number.isFinite(action.value))) reject('numeric variable required.');
        if (action.type === 'set' && (!Object.hasOwn(game.variables, action.variable) ||
          typeof game.variables[action.variable] !== typeof action.value ||
          (typeof action.value === 'number' && !Number.isFinite(action.value)))) reject('invalid assignment.');
        if (action.type === 'spawn' && (!prefabExists(action.prefab) || !vector(action.position) || !vector(action.velocity, -1200, 1200))) reject('invalid spawn action.');
        if (action.type === 'reflect' && (!['a', 'b'].includes(action.target) || !['x', 'y'].includes(action.axis))) reject('invalid reflection.');
        if (action.type === 'destroy' && !['a', 'b'].includes(action.target)) reject('invalid participant.');
        break;
      }
    }
  }
  const outgoing = new Map<string, string[]>();
  const ids = new Set<string>();
  const inbound = new Set<string>();
  const connections = new Set<string>();
  for (const edge of graph.edges) {
    if (!validId(edge.id) || ids.has(edge.id)) fail(`Invalid or duplicate edge ${edge.id}.`);
    ids.add(edge.id);
    const source = nodes.get(edge.sourceNodeId);
    const target = nodes.get(edge.targetNodeId);
    const port = source && registry[source.type].output[edge.sourcePortId];
    const other = target && registry[target.type].input[edge.targetPortId];
    if (!port || !other || port !== other) fail(`Edge ${edge.id}: missing or incompatible ports.`);
    const key = [edge.sourceNodeId, edge.sourcePortId, edge.targetNodeId, edge.targetPortId].join('/');
    if (connections.has(key)) fail(`Edge ${edge.id}: duplicate connection.`);
    connections.add(key);
    if (port !== 'execution') {
      const key = [edge.targetNodeId, edge.targetPortId].join('/');
      if (inbound.has(key)) fail(`Edge ${edge.id}: data ports accept one source.`);
      inbound.add(key);
    }
    outgoing.set(edge.sourceNodeId, [...(outgoing.get(edge.sourceNodeId) ?? []), edge.targetNodeId]);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  function visit(id: string) {
    if (visiting.has(id)) fail(`Node ${id}: cycles are unsupported.`);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const next of outgoing.get(id) ?? []) visit(next);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of nodes.keys()) visit(id);

}

export function graphFromGame(game: NonNullable<Project['game']>): LogicGraph {
  const nodes: LogicNode[] = [];
  const edges: LogicEdge[] = [];
  const add = (kind: LogicNode extends infer N ? N extends LogicNode ? Omit<N, 'id'> : never : never) => {
    const id = `node-${nodes.length + 1}`;
    nodes.push({ id, ...kind } as LogicNode);
    return id;
  };
  const connect = (sourceNodeId: string, targetNodeId: string) => edges.push({
    id: `edge-${edges.length + 1}`, sourceNodeId, targetNodeId, sourcePortId: 'next', targetPortId: 'in',
  });
  let update: string | undefined;
  const onUpdate = () => update ??= add({ type: 'on-update' });
  for (const [actor, { movement, shooting, spawn }] of Object.entries(game.actors)) {
    if (movement) connect(onUpdate(), add({ type: 'move', actor, options: movement }));
    if (shooting) connect(onUpdate(), add({ type: 'shoot', actor, options: shooting }));
    if (spawn) connect(onUpdate(), add({ type: 'timed-spawn', actor, options: spawn }));
  }
  for (const rule of game.collisions) {
    let last = add({ type: 'on-collision', layers: rule.layers });
    for (const action of rule.actions) {
      const next = add({ type: 'action', action });
      connect(last, next);
      last = next;
    }
  }
  return { nodes, edges };
}
