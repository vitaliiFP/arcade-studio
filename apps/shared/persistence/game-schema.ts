import { z } from 'zod';
import { bodyTypes, gameKeys } from '@arcade/core';

export const vectorSchema = z.strictObject({ x: z.number(), y: z.number() });
const key = z.enum(gameKeys);
const prefab = z.string();
const variable = z.union([z.number(), z.boolean()]);
export const actorSchema = z.strictObject({
  bodyType: z.enum(bodyTypes).optional(),
  collider: z.strictObject({
    shape: z.enum(['box', 'circle']), size: vectorSchema, layer: z.string(),
    mask: z.array(z.string()), offset: vectorSchema.optional(),
  }).optional(),
  velocity: vectorSchema.optional(),
  gravity: z.number().optional(),
  movement: z.strictObject({ keys: z.tuple([key, key, key, key]), speed: z.number(), bounds: z.boolean() }).optional(),
  shooting: z.strictObject({ key, prefab, cooldown: z.number(), offset: vectorSchema, velocity: vectorSchema }).optional(),
  spawn: z.strictObject({ prefab, interval: z.number(), min: vectorSchema, max: vectorSchema, velocity: vectorSchema }).optional(),
});
export const spriteSchema = z.strictObject({
  type: z.literal('sprite'), assetId: z.string(), opacity: z.number(), tint: z.string().optional(), size: vectorSchema,
});
const transform = z.strictObject({
  type: z.literal('transform'), position: vectorSchema, rotation: z.number(), scale: vectorSchema,
});
export const entitySchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  childrenIds: z.array(z.string()),
  text: z.strictObject({
    type: z.literal('text'), content: z.string(), fontSize: z.number(), color: z.string(),
    opacity: z.number(), align: z.enum(['left', 'center', 'right']), variable: z.string().optional(),
  }).optional(),
  components: z.union([z.tuple([transform]), z.tuple([transform, spriteSchema])]),
});
export const actionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('reflect'), target: z.enum(['a', 'b']), axis: z.enum(['x', 'y']) }),
  z.strictObject({ type: z.literal('destroy'), target: z.enum(['a', 'b']) }),
  z.strictObject({ type: z.literal('add'), variable: z.string(), value: z.number() }),
  z.strictObject({ type: z.literal('set'), variable: z.string(), value: variable }),
  z.strictObject({ type: z.literal('spawn'), prefab, position: vectorSchema, velocity: vectorSchema }),
  z.strictObject({ type: z.literal('finish') }),
]);
export const gameSchema = z.strictObject({
  actors: z.record(z.string(), actorSchema),
  prefabs: z.record(z.string(), z.strictObject({ actor: actorSchema, sprite: spriteSchema, parts: z.strictObject({
    rootEntityIds: z.array(z.string()), entities: z.record(z.string(), entitySchema), actors: z.record(z.string(), actorSchema),
  }).optional() })),
  variables: z.record(z.string(), variable),
  collisions: z.array(z.strictObject({ layers: z.tuple([z.string(), z.string()]), actions: z.array(actionSchema) })),
  hud: z.string().optional(), seed: z.number(),
});

const layers = z.tuple([z.string(), z.string()]);
const node = z.discriminatedUnion('type', [
  z.strictObject({ id: z.string(), type: z.enum(['on-start', 'on-update', 'if']) }),
  z.strictObject({ id: z.string(), type: z.literal('on-key'), key }),
  z.strictObject({ id: z.string(), type: z.literal('on-collision'), layers }),
  z.strictObject({ id: z.string(), type: z.literal('move'), actor: z.string(), options: actorSchema.shape.movement.unwrap() }),
  z.strictObject({ id: z.string(), type: z.literal('shoot'), actor: z.string(), options: actorSchema.shape.shooting.unwrap() }),
  z.strictObject({ id: z.string(), type: z.literal('timed-spawn'), actor: z.string(), options: actorSchema.shape.spawn.unwrap() }),
  z.strictObject({ id: z.string(), type: z.literal('action'), action: actionSchema }),
  z.strictObject({ id: z.string(), type: z.literal('get-position'), actor: z.string() }),
  z.strictObject({ id: z.string(), type: z.literal('set-position'), actor: z.string(), fallback: vectorSchema }),
  z.strictObject({ id: z.string(), type: z.literal('variable'), variable: z.string() }),
]);
export const logicSchema = z.strictObject({
  nodes: z.array(node),
  edges: z.array(z.strictObject({
    id: z.string(), sourceNodeId: z.string(), sourcePortId: z.string(), targetNodeId: z.string(), targetPortId: z.string(),
  })),
});
