import type { Actor, Key, Project, Vector2 } from '@arcade/core';
import type { Body, PendingSpawn } from '../world/body';
import { fixedStep } from './step';

export type Input = ReadonlySet<Key>;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const nextSeed = (seed: number) => (Math.imul(seed, 1664525) + 1013904223) >>> 0;

export function advanceBody(
  body: Readonly<Body>, actor: Actor, input: Input, settings: Project['settings'],
  seed: number, inherited: Vector2,
) {
  const { shooting, spawn } = actor;
  const bodyType = body.actor?.bodyType ?? 'dynamic';
  const movement = bodyType === 'static' ? undefined : actor.movement;
  let { x, y, vx, vy, cooldown, timer } = body;
  let shot: PendingSpawn | undefined;
  let timedSpawn: PendingSpawn | undefined;
  if (bodyType === 'static') {
    vx = vy = 0;
  } else if (movement) {
    const [left, right, up, down] = movement.keys;
    const dx = Number(input.has(right)) - Number(input.has(left));
    const dy = Number(input.has(down)) - Number(input.has(up));
    const magnitude = Math.max(1, Math.hypot(dx, dy));
    vx = dx * movement.speed / magnitude;
    vy = dy * movement.speed / magnitude;
  } else if (body.inputDriven) {
    vx = body.actor?.velocity?.x ?? 0;
    vy = body.actor?.velocity?.y ?? 0;
  }
  x += inherited.x;
  y += inherited.y;
  if (shooting) {
    cooldown = Math.max(0, cooldown - fixedStep);
    if (!cooldown && input.has(shooting.key)) {
      cooldown = shooting.cooldown;
      shot = {
        prefab: shooting.prefab, position: { x: x + shooting.offset.x, y: y + shooting.offset.y },
        velocity: shooting.velocity,
      };
    }
  }
  if (spawn) {
    timer = (timer ?? spawn.interval) - fixedStep;
    if (timer <= 0) {
      timer += spawn.interval;
      const seedX = nextSeed(seed);
      const seedY = nextSeed(seedX);
      seed = seedY;
      timedSpawn = {
        prefab: spawn.prefab,
        position: {
          x: spawn.min.x + (seedX / 0x100000000) * (spawn.max.x - spawn.min.x),
          y: spawn.min.y + (seedY / 0x100000000) * (spawn.max.y - spawn.min.y),
        },
        velocity: spawn.velocity,
      };
    }
  }
  vy = clamp(vy + (bodyType === 'dynamic' ? body.actor?.gravity ?? 0 : 0) * fixedStep, -1200, 1200);
  x += vx * fixedStep;
  y += vy * fixedStep;
  const { width, height } = settings;
  if (movement?.bounds) {
    x = clamp(x, 0, width);
    y = clamp(y, 0, height);
  }
  const outside = x < -160 || y < -160 || x > width + 160 || y > height + 160;
  return {
    x, y, vx, vy, cooldown, timer, inputDriven: Boolean(movement),
    seed, shot, timedSpawn, despawn: Boolean((body.spawned || body.actor?.velocity) && outside),
  };
}
