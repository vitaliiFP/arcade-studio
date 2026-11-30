import { animatedProperties, easings, assertProject, DomainError, type Project } from '@arcade/core';
import { z } from 'zod';

import { gameSchema, logicSchema, spriteSchema, vectorSchema as vector } from './game-schema';
const transform = z.strictObject({
  type: z.literal('transform'), position: vector, rotation: z.number(), scale: vector,
});
const sprite = spriteSchema;
const entity = z.strictObject({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  childrenIds: z.array(z.string()),
  text: z.strictObject({
    type: z.literal('text'), content: z.string(), fontSize: z.number(), color: z.string(),
    opacity: z.number(), align: z.enum(['left', 'center', 'right']), variable: z.string().optional(),
  }).optional(),
  components: z.union([z.tuple([transform]), z.tuple([transform, sprite])]),
});
const scene = z.strictObject({
  id: z.string(),
  name: z.string(),
  entities: z.record(z.string(), entity),
  rootEntityIds: z.array(z.string()),
});
const projectV1 = z.strictObject({
  id: z.string(),
  name: z.string(),
  entrySceneId: z.string(),
  scenes: z.tuple([scene]),
  assets: z.array(z.string()),
  game: gameSchema.optional(),
  logic: logicSchema.optional(),
  animation: z.strictObject({
    active: z.string().optional(),
    clips: z.array(z.strictObject({
      id: z.string(), name: z.string(), duration: z.number(), loop: z.boolean(),
      tracks: z.array(z.strictObject({
        entity: z.string(), property: z.enum(animatedProperties), keys: z.array(z.strictObject({
          time: z.number(), value: z.number(), easing: z.enum(easings),
        })),
      })),
    })),
  }).optional(),
  audio: z.strictObject({
    sounds: z.record(z.string(), z.strictObject({ name: z.string(), url: z.string() })),
    score: z.string().optional(), finish: z.string().optional(),
  }).optional(),
  images: z.record(z.string(), z.strictObject({ name: z.string(), url: z.string() })).optional(),
  settings: z.strictObject({ width: z.number(), height: z.number() }),
});
const localProjectFileV1 = z.strictObject({
  schemaVersion: z.literal(1),
  project: projectV1,
});

export type LocalProjectFileV1 = Readonly<{ schemaVersion: 1; project: Project }>;

export function encodeLocalProject(project: Project): LocalProjectFileV1 {
  assertProject(project);
  return { schemaVersion: 1, project };
}

export function decodeLocalProject(value: unknown): Project {
  if (typeof value === 'object' && value !== null && 'schemaVersion' in value &&
    typeof value.schemaVersion === 'number' && value.schemaVersion !== 1) {
    throw new DomainError('unsupported-version', 'This local project format version is unsupported.');
  }

  const decoded = localProjectFileV1.safeParse(value);
  if (!decoded.success) throw new DomainError('invalid-project-file', 'Invalid local project file.');
  assertProject(decoded.data.project);
  return decoded.data.project;
}
