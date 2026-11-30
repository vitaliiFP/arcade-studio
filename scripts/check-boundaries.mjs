import { readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { cwd } from 'node:process';
import ts from 'typescript';

const root = cwd();
const allowed = {
  core: [],
  editor: ['@arcade/core', '@arcade/runtime'],
  runtime: ['@arcade/core'],
  'renderer-pixi': ['@arcade/editor', 'pixi.js'],
};
const errors = [];

for (const [workspace, permissions] of Object.entries(allowed)) {
  const directory = join(root, 'packages', workspace);
  const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
  for (const group of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const name of Object.keys(manifest[group] ?? {})) {
      if (!permissions.includes(name)) errors.push(`${workspace} declares forbidden dependency ${name}`);
    }
  }
  for (const entry of readdirSync(join(directory, 'src'), { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.[cm]?[jt]sx?$/.test(entry.name)) continue;
    const file = join(entry.parentPath, entry.name);
    const source = ts.preProcessFile(readFileSync(file, 'utf8'), true, true);
    for (const { fileName } of [...source.importedFiles, ...source.referencedFiles, ...source.typeReferenceDirectives]) {
      const target = resolve(entry.parentPath, fileName);
      const permitted = fileName.startsWith('.') || isAbsolute(fileName)
        ? target === directory || target.startsWith(directory + sep)
        : permissions.some((name) => fileName === name || fileName.startsWith(name + '/'));
      if (!permitted) errors.push(`${file.slice(root.length + 1)} imports forbidden path ${fileName}`);
    }
  }
}

if (errors.length) throw new Error(errors.join('\n'));
