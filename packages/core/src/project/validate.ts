import { assertAnimation } from '../animation/timeline';
import { assertGame } from '../game/rules';
import { assertGraph } from '../logic/graph';
import { assertSceneEntities } from '../scene/validate';
import { assertAssets } from './assets';
import { validId } from './identity';
import { DomainError } from './error';
import type { Project } from './model';

function inRange(value: number, min: number, max: number) {
  return Number.isFinite(value) && value >= min && value <= max;
}

export function assertProject(project: Project): void {
  if (project.scenes.length !== 1 || project.scenes[0].id !== project.entrySceneId) {
    throw new DomainError('unsupported-scene', 'A project must contain exactly one entry scene.');
  }

  const [scene] = project.scenes;
  if (!validId(project.id) || !validId(scene.id) || !project.name.trim() || !scene.name.trim() ||
    !inRange(project.settings.width, 1, 8192) || !inRange(project.settings.height, 1, 8192)) {
    throw new DomainError('invalid-project', 'Invalid project or scene metadata.');
  }
  const assets = assertAssets(project);

  assertSceneEntities(scene, assets, project.game?.variables);
  assertGame(project);
  assertGraph(project);
  assertAnimation(project);
}
