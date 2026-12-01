import {
  assertProject, graphContextIssues, compose, getEntity, identity, type Action, type Actor,
  type GameDefinition, type Key, type Matrix, type Project, type Sprite, type TextComponent, type Variable, type Vector2,
} from '@arcade/core';
import { collisionCandidates, contact, matchSides } from '../collision/detection';
import { readNodeValue, resolveNode } from '../logic/node-effects';
import { resolveAction, type ActionEffect } from '../simulation/resolve-action';
import { Interpreter, type LogicContext } from '../logic/interpreter';
import { fixedStep } from '../simulation/step';
import { advanceBody, type Input } from '../simulation/advance-body';
import type { Body, PendingSpawn } from './body';
import { instantiatePrefab } from './prefab';
import { descendantsOf, inheritedDisplacement } from './hierarchy';
import { projectWorld, type WorldObject } from './view';

const emptyBehavior: Actor = Object.freeze({});
const maximumBodies = 512;
const maximumActions = 2048;

export class GameWorld {
  private readonly bodies = new Map<string, Body>();
  private readonly children = new Map<string, readonly string[]>();
  private readonly latchedBehaviors = new Map<string, Actor>();
  private overlaps = new Set<string>();
  private readonly values: Record<string, Variable>;
  private readonly definition?: GameDefinition;
  private seed: number;
  private nextId = 0;
  private over = false;
  private diagnostic = '';
  private exits: readonly string[] = [];
  private tick = 0;
  private readonly animation?: NonNullable<Project['animation']>['clips'][number];
  private readonly interpreter?: Interpreter;
  private readonly hasPositionNodes: boolean;
  private previousInput = new Set<Key>();

  constructor(private readonly project: Project) {
    assertProject(project);
    this.definition = project.game;
    this.animation = project.animation?.clips.find(({ id }) => id === project.animation?.active);
    const contextIssue = graphContextIssues(project.logic)[0];
    if (project.logic && !contextIssue) this.interpreter = new Interpreter(project.logic);
    this.hasPositionNodes = project.logic?.nodes.some(({ type }) => type === 'set-position') ?? false;
    this.seed = this.definition?.seed ?? 0;
    this.values = Object.assign(Object.create(null), this.definition?.variables);
    const [scene] = project.scenes;
    const stack = scene.rootEntityIds.map((id) => ({ id, parent: identity, parentId: undefined as string | undefined })).reverse();
    while (stack.length) {
      const { id, parent, parentId } = stack.pop()!;
      const entity = getEntity(scene, id);
      if (!entity?.enabled) continue;
      const [transform, sprite] = entity.components;
      const matrix = compose(parent, transform);
      const actor = this.definition && Object.hasOwn(this.definition.actors, id) ? this.definition.actors[id] : undefined;
      this.add(id, matrix, actor, sprite, actor?.velocity, false, entity.text, parentId);
      if (entity.childrenIds.length) this.children.set(id, entity.childrenIds);
      for (const child of [...entity.childrenIds].reverse()) stack.push({ id: child, parent: matrix, parentId: id });
    }
    if (contextIssue && !this.over) this.fail(contextIssue.message);
  }

  get finished() { return this.over; }
  get error() { return this.diagnostic; }
  get collisionExits() { return this.exits; }
  get elapsed() { return this.tick * fixedStep; }
  get variableValues(): Readonly<Record<string, Variable>> { return { ...this.values }; }
  get hud() {
    const name = this.definition?.hud;
    return name ? { name, value: this.values[name] } : undefined;
  }

  objects(): WorldObject[] { return this.view().objects; }

  view() {
    return projectWorld(this.project.scenes[0], this.bodies.values(), this.values, this.animation, this.elapsed);
  }

  step(input: Input) {
    if (this.over) return;
    this.tick++;
    const mutations: PendingSpawn[] = [];
    const removed = new Set<string>();
    const interpreter = this.interpreter;
    const overrides = new Map<string, Actor>();
    for (const body of this.bodies.values()) body.previous = { x: body.x, y: body.y };

    const context = (behaviors: Map<string, Actor>, a?: Body, b?: Body): LogicContext => ({
      read: (node) => readNodeValue(node, this.values, this.bodies),
      execute: (node, data) => {
        const effect = resolveNode(node, data);
        if (!effect) return 'next';
        switch (effect.kind) {
          case 'behavior':
            behaviors.set(effect.id, { ...behaviors.get(effect.id), ...effect.behavior });
            break;
          case 'action':
            this.apply(effect.action, a, b, removed, mutations);
            break;
          case 'branch': return effect.port;
          case 'position': {
            const actor = this.bodies.get(effect.id);
            if (actor && !removed.has(actor.id)) this.place(actor, effect.position, a !== undefined);
            break;
          }
        }
        return 'next';
      },
    });
    if (interpreter) {
      interpreter.beginTick();
      const eventContext = context(this.latchedBehaviors);
      if (this.tick === 1) interpreter.fire('on-start', () => this.over ? undefined : eventContext);
      interpreter.fire('on-key', (node) => !this.over && node.type === 'on-key' && input.has(node.key) &&
        !this.previousInput.has(node.key) ? eventContext : undefined);
      const tickContext = context(overrides);
      interpreter.fire('on-update', () => this.over ? undefined : tickContext);
      if (interpreter.aborted) { this.fail('Logic node budget exceeded.'); return; }
      this.previousInput = new Set(input);
    }
    for (const body of this.bodies.values()) {
      if (removed.has(body.id)) continue;
      const persistent = this.latchedBehaviors.get(body.id);
      const current = overrides.get(body.id);
      if (!body.actor && !body.parentId && !persistent && !current && !body.inputDriven) continue;
      const actor = interpreter && !body.spawned
        ? persistent && current ? { ...persistent, ...current } : current ?? persistent
        : body.actor;
      const moved = advanceBody(body, actor ?? emptyBehavior, input, this.project.settings, this.seed, inheritedDisplacement(body, this.bodies));
      body.x = moved.x;
      body.y = moved.y;
      body.vx = moved.vx;
      body.vy = moved.vy;
      body.cooldown = moved.cooldown;
      body.timer = moved.timer;
      body.inputDriven = moved.inputDriven;
      this.seed = moved.seed;
      if (moved.shot) mutations.push(moved.shot);
      if (moved.timedSpawn) mutations.push(moved.timedSpawn);
      if (moved.despawn) removed.add(body.id);
    }

    const active = [...this.bodies.values()].filter((body) => body.actor?.collider);
    // A graph can reposition a later participant during collision handling.
    const candidates = active.length > 12 && !this.hasPositionNodes ? collisionCandidates(active) : undefined;
    const nextOverlaps = new Set<string>();
    let actions = 0;
    for (let i = 0; i < active.length && !this.over; i++) {
      const a = active[i]!;
      const ca = a.actor!.collider!;
      const row = candidates?.[i];
      const count = row?.length ?? active.length - i - 1;
      for (let index = 0; index < count && !this.over; index++) {
        const b = active[row ? row[index]! : i + 1 + index]!;
        const cb = b.actor!.collider!;
        if (!ca.mask.includes(cb.layer) || !cb.mask.includes(ca.layer) || removed.has(a.id) || removed.has(b.id)) continue;
        const pair = JSON.stringify([a.id, b.id]);
        const collision = contact(a, b, ca, cb);
        if (collision.touching) nextOverlaps.add(pair);
        if (!collision.crossed || this.overlaps.has(pair)) continue;

        if (interpreter) {
          interpreter.fire('on-collision', (node) => {
            if (node.type !== 'on-collision' || this.over || removed.has(a.id) || removed.has(b.id)) return undefined;
            const sides = matchSides(node.layers, ca, cb);
            return sides === 'direct' ? context(this.latchedBehaviors, a, b)
              : sides === 'reverse' ? context(this.latchedBehaviors, b, a) : undefined;
          });
          if (interpreter.aborted) this.fail('Logic node budget exceeded.');
          continue;
        }

        for (const rule of this.definition?.collisions ?? []) {
          if (removed.has(a.id) || removed.has(b.id)) break;
          const sides = matchSides(rule.layers, ca, cb);
          if (!sides) continue;
          if ((actions += rule.actions.length) > maximumActions) {
            this.fail('Collision action budget exceeded.');
            break;
          }
          for (const action of rule.actions) this.apply(action, sides === 'direct' ? a : b, sides === 'direct' ? b : a, removed, mutations);
          if (this.over) break;
        }
      }
    }

    for (const id of removed) {
      const parentId = this.bodies.get(id)?.parentId;
      this.bodies.delete(id);
      this.latchedBehaviors.delete(id);
      if (parentId) this.children.set(parentId, (this.children.get(parentId) ?? []).filter((child) => child !== id));
      this.children.delete(id);
    }
    const retained = new Set([...nextOverlaps].filter((key) => {
      const [a, b] = JSON.parse(key) as [string, string];
      return !removed.has(a) && !removed.has(b);
    }));
    this.exits = [...new Set([...this.overlaps, ...nextOverlaps])].filter((pair) => !retained.has(pair));
    this.overlaps = retained;
    const spawns: ReturnType<typeof instantiatePrefab> = [];
    for (const { prefab, position, velocity } of mutations) {
      const asset = this.definition?.prefabs[prefab];
      if (!asset) continue;
      const parts = instantiatePrefab(asset, `~${++this.nextId}`, position, velocity);
      if (spawns.length + parts.length + this.bodies.size > maximumBodies) {
        this.fail('Runtime entity budget exceeded.');
        return;
      }
      spawns.push(...parts);
    }
    for (const { id, matrix, actor, sprite, velocity, text, parentId } of spawns) {
      this.add(id, matrix, actor, sprite, velocity, true, text, parentId);
      if (parentId) this.children.set(parentId, [...(this.children.get(parentId) ?? []), id]);
    }
  }

  private apply(action: Action, a: Body | undefined, b: Body | undefined, removed: Set<string>, spawned: PendingSpawn[]) {
    const effect = resolveAction(action, this.values, a && b ? { a, b } : undefined);
    this.commitEffect(effect, removed, spawned);
  }

  private commitEffect(effect: ActionEffect, removed: Set<string>, spawned: PendingSpawn[]) {
    switch (effect.kind) {
      case 'velocity': {
        const target = this.bodies.get(effect.id)!;
        target.vx = effect.vx;
        target.vy = effect.vy;
        break;
      }
      case 'remove': removed.add(effect.id); break;
      case 'variable': this.values[effect.id] = effect.value; break;
      case 'spawn': spawned.push(effect.request); break;
      case 'finish': this.over = true; break;
      case 'error': this.fail(effect.message); break;
    }
  }

  private add(id: string, matrix: Matrix, actor: Actor | undefined, sprite: Sprite | undefined, velocity: Vector2 | undefined, spawned: boolean, text?: TextComponent, parentId?: string) {
    if (this.bodies.size >= maximumBodies) { this.fail('Runtime entity budget exceeded.'); return; }
    const [, , , , x, y] = matrix;
    this.bodies.set(id, {
      id, parentId, matrix, x, y, previous: { x, y }, vx: velocity?.x ?? 0, vy: velocity?.y ?? 0,
      cooldown: 0, actor, sprite, spawned, text,
    });
  }

  private place(body: Body, position: Vector2, propagate: boolean) {
    const dx = position.x - body.x;
    const dy = position.y - body.y;
    body.x = position.x;
    body.y = position.y;
    if (propagate) {
      for (const child of descendantsOf(body.id, this.children, this.bodies)) {
        child.x += dx;
        child.y += dy;
      }
    }
  }

  private fail(message: string) {
    this.diagnostic = message;
    this.over = true;
  }
}
