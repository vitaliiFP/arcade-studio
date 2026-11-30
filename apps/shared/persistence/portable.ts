import type { Project } from '@arcade/core';
import { decodeLocalProject, encodeLocalProject } from './project-file';

export const portableLimit = 12 * 1024 * 1024;

export function serializeProject(project: Project) {
  return JSON.stringify({ kind: 'arcade-studio-project', ...encodeLocalProject(project) });
}

export async function deserializeProject(text: string): Promise<Project> {
  const { kind, ...file } = JSON.parse(text);
  if (kind !== 'arcade-studio-project') throw new Error('Choose an Arcade Studio project file.');
  const project = decodeLocalProject(file);
  for (const { url } of Object.values(project.images ?? {})) {
    const image = await createImageBitmap(await (await fetch(url)).blob());
    try {
      if (image.width > 4096 || image.height > 4096) throw new Error('A project image exceeds 4096 × 4096.');
    } finally { image.close(); }
  }
  return project;
}

export function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
