import legacyFile from '../fixtures/project-v1.arcade.json';
import { describe, expect, it } from 'vitest';
import { createDemoProject } from '../../packages/core/src';
import { decodeLocalProject, encodeLocalProject } from '../../apps/shared/persistence/project-file';

describe('version 1 local project codec', () => {
  it('opens a legacy V1 fixture with no tint or prefab parts', () => {
    const { kind: _kind, ...file } = legacyFile;
    void _kind;
    const decoded = decodeLocalProject(file);
    expect(decoded.game?.prefabs.bolt?.parts).toBeUndefined();
    expect(decoded.scenes[0].entities.player?.components[1]?.tint).toBeUndefined();
    expect(encodeLocalProject(decoded)).toEqual(file);
  });
  it('round-trips a project and its built-in assets', () => {
    const project = createDemoProject();
    const encoded = structuredClone(encodeLocalProject(project));
    expect(decodeLocalProject(encoded)).toEqual(project);
  });

  it('rejects unknown versions and malformed project data', () => {
    expect(() => decodeLocalProject({ schemaVersion: 2, project: {} })).toThrow('unsupported');
    expect(() => decodeLocalProject({ schemaVersion: 1, project: {} })).toThrow('Invalid local project file');
  });

  it('rejects a well-shaped document with missing assets or hierarchy references', () => {
    const project = createDemoProject();
    expect(() => decodeLocalProject({ schemaVersion: 1, project: { ...project, assets: [] } })).toThrow('missing asset');
    const [scene] = project.scenes;
    expect(() => decodeLocalProject({
      schemaVersion: 1, project: { ...project, scenes: [{ ...scene, rootEntityIds: ['unknown'] }] },
    })).toThrow('missing entity');
  });
});
