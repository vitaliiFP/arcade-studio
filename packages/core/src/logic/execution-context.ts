import { requiresCollisionParticipant } from '../game/action-context';
import { registry, type LogicGraph, type LogicNode } from './graph';

export interface GraphContextIssue {
  readonly eventId: string;
  readonly nodeId: string;
  readonly message: string;
}

export function graphContextIssues(graph?: LogicGraph): readonly GraphContextIssue[] {
  if (!graph) return [];
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const executable = new Map<string, LogicNode[]>();
  for (const edge of graph.edges) {
    const source = nodes.get(edge.sourceNodeId);
    const target = nodes.get(edge.targetNodeId);
    if (!source || !target || registry[source.type].output[edge.sourcePortId] !== 'execution') continue;
    const children = executable.get(source.id) ?? [];
    children.push(target);
    executable.set(source.id, children);
  }

  const issues: GraphContextIssue[] = [];
  for (const event of graph.nodes) {
    if (event.type !== 'on-start' && event.type !== 'on-key' && event.type !== 'on-update') continue;
    const visited = new Set<string>();
    const pending = [...(executable.get(event.id) ?? [])];
    while (pending.length) {
      const node = pending.pop()!;
      if (visited.has(node.id)) continue;
      visited.add(node.id);
      if (node.type === 'action' && requiresCollisionParticipant(node.action)) {
        issues.push({
          eventId: event.id, nodeId: node.id,
          message: `Node ${node.id} (${node.action.type}) needs collision participants, but is reachable from ${event.type} node ${event.id}.`,
        });
      }
      for (const next of executable.get(node.id) ?? []) pending.push(next);
    }
  }
  return issues;
}

export function newGraphContextIssue(previous: LogicGraph | undefined, graph: LogicGraph | undefined): GraphContextIssue | undefined {
  const oldIssues = new Set(graphContextIssues(previous).map(({ eventId, nodeId }) => `${eventId}/${nodeId}`));
  return graphContextIssues(graph).find(({ eventId, nodeId }) => !oldIssues.has(`${eventId}/${nodeId}`));
}
