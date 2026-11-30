import { Interpreter, type LogicContext } from './logic';
import {
  assertProject, clipTime, sampleEntity, resolveText, type ResolvedText, type TextComponent, compose, getEntity, identity, type Action, type Actor, type Collider,
  type GameDefinition, type Key, type Matrix, type Project, type Sprite, type Variable, type Vector2,
} from '@arcade/core';

export const fixedStep = 1 / 120;
export type Input = ReadonlySet<Key>;

export interface WorldObject {
  readonly id: string;
  readonly matrix: Matrix;
  readonly sprite: Sprite;
}
export interface WorldLabel {
  readonly id: string;
  readonly matrix: Matrix;
  readonly text: ResolvedText;
}
interface Body {
  id: string;
  matrix: Matrix;
  x: number;
  y: number;
  previous: Vector2;
  vx: number;
  vy: number;
  cooldown: number;
  timer?: number;
  actor?: Actor;
  sprite?: Sprite;
  text?: TextComponent;
  spawned: boolean;
}
interface PendingSpawn {
  prefab: string;
  position: Vector2;
  velocity: Vector2;
}

const maximumBodies = 512;
const maximumActions = 2048;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

function overlap(a: Collider, b: Collider, dx: number, dy: number) {
  const [ax, ay, bx, by] = [a.size.x / 2, a.size.y / 2, b.size.x / 2, b.size.y / 2];
  if (a.shape === 'box' && b.shape === 'box') return Math.abs(dx) <= ax + bx && Math.abs(dy) <= ay + by;
  if (a.shape === 'circle' && b.shape === 'circle') return dx * dx + dy * dy <= (ax + bx) ** 2;
  const circle = a.shape === 'circle' ? ax : bx;
  const boxX = a.shape === 'box' ? ax : bx;
  const boxY = a.shape === 'box' ? ay : by;
  return Math.max(0, Math.abs(dx) - boxX) ** 2 + Math.max(0, Math.abs(dy) - boxY) ** 2 <= circle ** 2;
}

function contact(a: Body, b: Body, first: Collider, second: Collider) {
  const ox = (first.offset?.x ?? 0) - (second.offset?.x ?? 0);
  const oy = (first.offset?.y ?? 0) - (second.offset?.y ?? 0);
  const x0 = a.previous.x - b.previous.x + ox;
  const y0 = a.previous.y - b.previous.y + oy;
  const x1 = a.x - b.x + ox;
  const y1 = a.y - b.y + oy;
  const touching = overlap(first, second, x1, y1);
  const steps = Math.min(16, Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4)));
  let crossed = touching;
  for (let i = 0; i < steps && !crossed; i++) {
    const t = i / steps;
    crossed = overlap(first, second, x0 + t * (x1 - x0), y0 + t * (y1 - y0));
  }
  return { touching, crossed };
}

// A conservative swept bound only removes pairs that cannot reach narrow phase.
function collisionCandidates(bodies: readonly Body[]): number[][] {
  const padding = 1e-8;
  const rows: number[][] = bodies.map(() => []);
  const intervals = bodies.map((body, index) => {
    const { shape, size, offset } = body.actor!.collider!;
    const halfX = size.x / 2 + padding;
    const halfY = (shape === 'circle' ? size.x : size.y) / 2 + padding;
    const x = offset?.x ?? 0;
    const y = offset?.y ?? 0;
    return {
      index, left: Math.min(body.previous.x, body.x) + x - halfX,
      right: Math.max(body.previous.x, body.x) + x + halfX,
      top: Math.min(body.previous.y, body.y) + y - halfY,
      bottom: Math.max(body.previous.y, body.y) + y + halfY,
    };
  }).sort((a, b) => a.left - b.left);
  for (let i = 0; i < intervals.length; i++) {
    const a = intervals[i]!;
    for (let j = i + 1; j < intervals.length; j++) {
      const b = intervals[j]!;
      if (b.left > a.right) break;
      if (a.top > b.bottom || b.top > a.bottom) continue;
      rows[Math.min(a.index, b.index)]!.push(Math.max(a.index, b.index));
    }
  }
  for (const row of rows) row.sort((a, b) => a - b);
  return rows;
}

export class GameWorld {
  private readonly bodies = new Map<string, Body>();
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
    if (project.logic) this.interpreter = new Interpreter(project.logic);
    this.hasPositionNodes = project.logic?.nodes.some(({ type }) => type === 'set-position') ?? false;
    this.seed = this.definition?.seed ?? 0;
    this.values = Object.assign(Object.create(null), this.definition?.variables);
    const [scene] = project.scenes;
    const stack = scene.rootEntityIds.map((id) => ({ id, parent: identity })).reverse();
    while (stack.length) {
      const { id, parent } = stack.pop()!;
      const entity = getEntity(scene, id);
      if (!entity?.enabled) continue;
      const [transform, sprite] = entity.components;
      const matrix = compose(parent, transform);
      const actor = this.definition && Object.hasOwn(this.definition.actors, id) ? this.definition.actors[id] : undefined;
      this.add(id, matrix, actor, sprite, actor?.velocity, false, entity.text);
      for (const child of [...entity.childrenIds].reverse()) stack.push({ id: child, parent: matrix });
    }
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

  view(): { objects: WorldObject[]; labels: WorldLabel[] } {
    const objects: WorldObject[] = [];
    const labels: WorldLabel[] = [];
    const poses = new Map<string, { matrix: Matrix; sprite?: Sprite }>();
    const clip = this.animation;
    if (clip) {
      const scene = this.project.scenes[0];
      const pending = scene.rootEntityIds.map((id) => ({ id, parent: identity })).reverse();
      while (pending.length) {
        const { id, parent } = pending.pop()!;
        const entity = getEntity(scene, id);
        if (!entity?.enabled) continue;
        const { transform, sprite } = sampleEntity(entity, clip.tracks.filter((track) => track.entity === id), clipTime(clip, this.elapsed));
        const matrix = compose(parent, transform);
        poses.set(id, { matrix, sprite });
        for (const child of [...entity.childrenIds].reverse()) pending.push({ id: child, parent: matrix });
      }
    }
    for (const body of this.bodies.values()) {
      const pose = poses.get(body.id);
      const matrix = pose?.matrix ?? body.matrix;
      const placed: Matrix = [matrix[0], matrix[1], matrix[2], matrix[3], body.x + matrix[4] - body.matrix[4], body.y + matrix[5] - body.matrix[5]];
      if (body.sprite) objects.push({ id: body.id, matrix: placed, sprite: pose?.sprite ?? body.sprite });
      if (body.text) labels.push({ id: body.id, matrix: placed, text: resolveText(body.text, this.values) });
    }
    return { objects, labels };
  }

  step(input: Input) {
    if (this.over) return;
    this.tick++;
    const mutations: PendingSpawn[] = [];
    const removed = new Set<string>();
    const { width, height } = this.project.settings;
    const interpreter = this.interpreter;
    const overrides = new Map<string, Actor>();
    const context = (a?: Body, b?: Body): LogicContext => ({
      read: (node) => {
        if (node.type === 'variable') return typeof this.values[node.variable] === 'boolean' ? this.values[node.variable] as boolean : undefined;
        if (node.type === 'get-position') {
          const actor = this.bodies.get(node.actor);
          if (actor) return { x: actor.x, y: actor.y };
        }
      },
      execute: (node, data) => {
        switch (node.type) {
          case 'move': overrides.set(node.actor, { ...overrides.get(node.actor), movement: node.options }); break;
          case 'shoot': overrides.set(node.actor, { ...overrides.get(node.actor), shooting: node.options }); break;
          case 'timed-spawn': overrides.set(node.actor, { ...overrides.get(node.actor), spawn: node.options }); break;
          case 'action': this.apply(node.action, a, b, removed, mutations); break;
          case 'if': return data === true ? 'yes' : 'no';
          case 'set-position': {
            const actor = this.bodies.get(node.actor);
            const position = typeof data === 'object' ? data : node.fallback;
            if (actor && !removed.has(actor.id)) {
              actor.x = position.x;
              actor.y = position.y;
            }
            break;
          }
        }
        return 'next';
      },
    });
    if (interpreter) {
      interpreter.beginTick();
      if (this.tick === 1) interpreter.fire('on-start', () => true, context());
      interpreter.fire('on-key', (node) => node.type === 'on-key' && input.has(node.key) && !this.previousInput.has(node.key), context());
      interpreter.fire('on-update', () => true, context());
      if (interpreter.aborted) { this.fail('Logic node budget exceeded.'); return; }
      this.previousInput = new Set(input);
    }
    for (const body of this.bodies.values()) {
      body.previous = { x: body.x, y: body.y };
      if (removed.has(body.id)) continue;
      const { movement, shooting, spawn } = interpreter ? overrides.get(body.id) ?? {} : body.actor ?? {};
      if (movement) {
        const [left, right, up, down] = movement.keys;
        const dx = Number(input.has(right)) - Number(input.has(left));
        const dy = Number(input.has(down)) - Number(input.has(up));
        const magnitude = Math.max(1, Math.hypot(dx, dy));
        body.vx = dx * movement.speed / magnitude;
        body.vy = dy * movement.speed / magnitude;
      }
      if (shooting) {
        body.cooldown = Math.max(0, body.cooldown - fixedStep);
        if (!body.cooldown && input.has(shooting.key)) {
          body.cooldown = shooting.cooldown;
          mutations.push({ prefab: shooting.prefab, position: { x: body.x + shooting.offset.x, y: body.y + shooting.offset.y }, velocity: shooting.velocity });
        }
      }
      if (spawn) {
        body.timer = (body.timer ?? spawn.interval) - fixedStep;
        if (body.timer <= 0) {
          body.timer += spawn.interval;
          const x = spawn.min.x + this.random() * (spawn.max.x - spawn.min.x);
          const y = spawn.min.y + this.random() * (spawn.max.y - spawn.min.y);
          mutations.push({ prefab: spawn.prefab, position: { x, y }, velocity: spawn.velocity });
        }
      }
      body.vy = clamp(body.vy + (body.actor?.gravity ?? 0) * fixedStep, -1200, 1200);
      body.x += body.vx * fixedStep;
      body.y += body.vy * fixedStep;
      if (movement?.bounds) {
        body.x = clamp(body.x, 0, width);
        body.y = clamp(body.y, 0, height);
      }
      if ((body.spawned || body.actor?.velocity) && (body.x < -160 || body.y < -160 || body.x > width + 160 || body.y > height + 160)) removed.add(body.id);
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
          interpreter.fire('on-collision', (node) => node.type === 'on-collision' && !removed.has(a.id) && !removed.has(b.id) &&
            node.layers[0] === ca.layer && node.layers[1] === cb.layer, context(a, b));
          interpreter.fire('on-collision', (node) => node.type === 'on-collision' && !removed.has(a.id) && !removed.has(b.id) &&
            ca.layer !== cb.layer && node.layers[0] === cb.layer && node.layers[1] === ca.layer, context(b, a));
          if (interpreter.aborted) this.fail('Logic node budget exceeded.');
          continue;
        }

        for (const rule of this.definition?.collisions ?? []) {
          if (removed.has(a.id) || removed.has(b.id)) break;
          const direct = rule.layers[0] === ca.layer && rule.layers[1] === cb.layer;
          const reverse = rule.layers[0] === cb.layer && rule.layers[1] === ca.layer;
          if (!direct && !reverse) continue;
          if ((actions += rule.actions.length) > maximumActions) {
            this.fail('Collision action budget exceeded.');
            break;
          }
          for (const action of rule.actions) this.apply(action, direct ? a : b, direct ? b : a, removed, mutations);
          if (this.over) break;
        }
      }
    }

    for (const id of removed) this.bodies.delete(id);
    const retained = new Set([...nextOverlaps].filter((key) => {
      const [a, b] = JSON.parse(key) as [string, string];
      return !removed.has(a) && !removed.has(b);
    }));
    this.exits = [...new Set([...this.overlaps, ...nextOverlaps])].filter((pair) => !retained.has(pair));
    this.overlaps = retained;
    if (mutations.length + this.bodies.size > maximumBodies) {
      this.fail('Runtime entity budget exceeded.');
      return;
    }
    for (const { prefab, position, velocity } of mutations) {
      const asset = this.definition?.prefabs[prefab];
      if (asset) this.add(`~${++this.nextId}`, [1, 0, 0, 1, position.x, position.y], asset.actor, asset.sprite, velocity, true);
    }
  }

  private apply(action: Action, a: Body | undefined, b: Body | undefined, removed: Set<string>, spawned: PendingSpawn[]) {
    switch (action.type) {
      case 'reflect': {
        const target = action.target === 'a' ? a : b;
        if (target && action.axis === 'x') target.vx *= -1;
        if (target && action.axis === 'y') target.vy *= -1;
        break;
      }
      case 'destroy': {
        const target = action.target === 'a' ? a : b;
        if (target) removed.add(target.id);
        break;
      }
      case 'add': {
        const next = Number(this.values[action.variable]) + action.value;
        if (!Number.isFinite(next)) this.fail('Variable exceeded its numeric range.');
        else this.values[action.variable] = next;
        break;
      }
      case 'set': this.values[action.variable] = action.value; break;
      case 'spawn': spawned.push(action); break;
      case 'finish': this.over = true; break;
    }
  }

  private add(id: string, matrix: Matrix, actor: Actor | undefined, sprite: Sprite | undefined, velocity: Vector2 | undefined, spawned: boolean, text?: TextComponent) {
    if (this.bodies.size >= maximumBodies) { this.fail('Runtime entity budget exceeded.'); return; }
    const [, , , , x, y] = matrix;
    this.bodies.set(id, {
      id, matrix, x, y, previous: { x, y }, vx: velocity?.x ?? 0, vy: velocity?.y ?? 0,
      cooldown: 0, actor, sprite, spawned, text,
    });
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 0x100000000;
  }

  private fail(message: string) {
    this.diagnostic = message;
    this.over = true;
  }
}

export interface ClockPort {
  request(callback: (timeMs: number) => void): number;
  cancel(handle: number): void;
}

export class FixedLoop {
  private handle: number | undefined;
  private timestamp: number | undefined;
  private accumulator = 0;
  constructor(private readonly clock: ClockPort, private readonly step: () => boolean, private readonly paint: () => void) {}

  start() {
    if (this.handle === undefined) this.handle = this.clock.request(this.frame);
  }

  stop() {
    if (this.handle !== undefined) this.clock.cancel(this.handle);
    this.handle = this.timestamp = undefined;
    this.accumulator = 0;
  }

  private frame = (timestamp: number) => {
    this.handle = undefined;
    const duration = this.timestamp === undefined ? 0 : Math.min(0.1, Math.max(0, (timestamp - this.timestamp) / 1000));
    this.timestamp = timestamp;
    this.accumulator += duration;
    for (let i = 0; this.accumulator >= fixedStep && i < 8; i++) {
      this.accumulator -= fixedStep;
      if (!this.step()) { this.paint(); this.stop(); return; }
    }
    this.accumulator %= fixedStep;
    this.paint();
    this.start();
  };
}
