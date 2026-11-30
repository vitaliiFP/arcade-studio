import { makeEntity, type Actor, type Project } from '../packages/core/src/index';
import { GameWorld } from '../packages/runtime/src/index';

function fixture(): Project {
  const actors: Record<string, Actor> = {};
  const entities = Object.fromEntries(Array.from({ length: 400 }, (_, index) => {
    const id = 'body-' + index;
    const group = Math.floor(index / 2);
    const second = index % 2 === 1;
    const x = 50 + group % 20 * 100 + (second ? 20 : 0);
    const y = 50 + Math.floor(group / 20) * 100;
    const layer = second ? 'blue' : 'red';
    actors[id] = {
      collider: { size: { x: 14, y: 14 }, shape: index % 4 === 0 ? 'circle' : 'box', layer, mask: [second ? 'red' : 'blue'] },
      ...(second ? { velocity: { x: -17, y: 0 } } : {}),
    };
    return [id, makeEntity(id, id, x, y, 'beacon')];
  }));
  return {
    id: 'collision-profile', name: 'Collision profile', entrySceneId: 'grid',
    assets: ['beacon'], settings: { width: 2100, height: 1050 },
    scenes: [{ id: 'grid', name: 'Grid', entities, rootEntityIds: Object.keys(entities) }],
    game: {
      seed: 1307, actors, variables: { contacts: 0 }, prefabs: {},
      collisions: [{ layers: ['red', 'blue'], actions: [{ type: 'add', variable: 'contacts', value: 1 }] }],
    },
  };
}

const stepsPerSample = 120;
const sampleCount = 15;
const project = fixture();

export function profileCollisionSteps() {
  const samplesMs: number[] = [];
  let contacts: number | boolean | undefined;
  let finalPositions = 0;
  const input = new Set<never>();
  for (let trial = -3; trial < sampleCount; trial++) {
    const world = new GameWorld(project);
    const start = performance.now();
    for (let step = 0; step < stepsPerSample; step++) world.step(input);
    const elapsed = performance.now() - start;
    if (world.error) throw new Error(world.error);
    if (trial >= 0) samplesMs.push(elapsed / stepsPerSample);
    contacts = world.variableValues.contacts;
    finalPositions = world.objects().reduce((sum, { matrix }) => sum + matrix[4] + matrix[5], 0);
  }
  return { bodies: 400, stepsPerSample, samplesMs, contacts, finalPositions };
}
