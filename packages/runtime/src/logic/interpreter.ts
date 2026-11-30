import { registry, type LogicEdge, type LogicGraph, type LogicNode, type NodeType, type Vector2 } from '@arcade/core';

export type Data = boolean | Vector2 | undefined;
export interface LogicContext {
  read(node: LogicNode): Data;
  execute(node: LogicNode, data: Data): 'next' | 'yes' | 'no';
}

export class Interpreter {
  private readonly nodes: ReadonlyMap<string, LogicNode>;
  private readonly outgoing = new Map<string, LogicEdge[]>();
  private readonly inputs = new Map<string, LogicNode>();
  private remaining = 0;
  aborted = false;

  constructor(readonly graph: LogicGraph) {
    this.nodes = new Map(graph.nodes.map((node) => [node.id, node]));
    for (const edge of graph.edges) {
      const source = this.nodes.get(edge.sourceNodeId)!;
      const output = registry[source.type].output[edge.sourcePortId];
      if (output === 'execution') {
        const key = `${edge.sourceNodeId}/${edge.sourcePortId}`;
        const connections = this.outgoing.get(key) ?? [];
        connections.push(edge);
        this.outgoing.set(key, connections);
      } else {
        this.inputs.set(`${edge.targetNodeId}/${edge.targetPortId}`, source);
      }
    }
  }

  beginTick() { this.remaining = 1024; }

  fire(type: NodeType, contextFor: (node: LogicNode) => LogicContext | undefined) {
    for (const event of this.graph.nodes) {
      if (event.type !== type) continue;
      const context = contextFor(event);
      if (!context) continue;
      const pending = [event];
      while (pending.length) {
        if (--this.remaining < 0) { this.aborted = true; return; }
        const node = pending.pop()!;
        const port = node.type === 'if' ? 'condition' : node.type === 'set-position' ? 'position' : '';
        const source = port ? this.inputs.get(`${node.id}/${port}`) : undefined;
        const output = context.execute(node, source ? context.read(source) : undefined);
        const targets = this.outgoing.get(`${node.id}/${output}`) ?? [];
        for (let index = targets.length - 1; index >= 0; index--) pending.push(this.nodes.get(targets[index]!.targetNodeId)!);
      }
    }
  }
}
