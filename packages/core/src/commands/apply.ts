import { newGraphContextIssue } from '../logic/execution-context';
import { DomainError } from '../project/error';
import type { Project } from '../project/model';
import { assertProject } from '../project/validate';
import { editEntities } from './entities';
import type { AssetCommand, EditCommand } from './types';

function editAssets(project: Project, command: AssetCommand): Project {
  const images = { ...project.images };
  if (command.type === 'asset.add') {
    if (project.assets.includes(command.id)) throw new DomainError('duplicate-asset', 'Asset ID already exists.');
    return { ...project, assets: [...project.assets, command.id], images: { ...images, [command.id]: { ...command.image } } };
  }
  if (!Object.hasOwn(images, command.id)) return project;
  delete images[command.id];
  return { ...project, images, assets: project.assets.filter((id) => id !== command.id) };
}

export function applyCommand(project: Project, command: EditCommand): Project {
  if (command.type === 'batch') return command.commands.reduce(applyCommand, project);

  let next: Project;
  switch (command.type) {
    case 'asset.add':
    case 'asset.remove': next = editAssets(project, command); break;
    case 'audio.update': next = { ...project, audio: structuredClone(command.audio) }; break;
    case 'animation.update': next = { ...project, animation: structuredClone(command.animation) }; break;
    case 'graph.update': next = { ...project, logic: structuredClone(command.graph) }; break;
    case 'game.update': next = { ...project, game: structuredClone(command.game) }; break;
    default: next = editEntities(project, command);
  }
  if (next !== project) {
    assertProject(next);
    if (command.type === 'graph.update') {
      const issue = newGraphContextIssue(project.logic, next.logic);
      if (issue) throw new DomainError('invalid-graph-context', issue.message);
    }
  }
  return next;
}
