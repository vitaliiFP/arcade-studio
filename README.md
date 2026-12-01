# Arcade Studio

Arcade Studio is a local-first 2D game editor with React and Vue frontends. Both apps use the same TypeScript document model, commands, game runtime, and PixiJS rendering adapter. The built-in Space Shooter and Breakout demos can be edited, played and exported.

- [React demo](https://vitaliifp.github.io/arcade-studio/react/)
- [Vue demo](https://vitaliifp.github.io/arcade-studio/vue/)
- [Demo recording](docs/demo.mp4)
- [Benchmark and raw results](docs/performance.md)

![Arcade Studio editor](docs/editor-preview.png)

## Run locally

Use Node 22.16.0 and pnpm 10.21.0.

```sh
pnpm install --frozen-lockfile
pnpm dev:react
```

Open [React at localhost:5173](http://localhost:5173) or run `pnpm dev:vue` for [Vue at localhost:5174](http://localhost:5174).

## Edit and play

- Use the hierarchy and Inspector to select or edit entities. Use **Canvas tool** to choose Move, Rotate or Scale, hold Alt to pan, and scroll to zoom. Expand or collapse branches in the hierarchy. Entity actions can hide or lock an object in the editor independently of its gameplay state. The Inspector edits sprite size, opacity and tint. Escape cancels a drag. Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z work outside input fields.
- Select **Play** and use arrow keys to move. Space fires in Space Shooter. **Pause**, **Restart** and **Stop** control the isolated runtime. Open either example through **Open example**.
- **Game configuration** has forms for actors, colliders, prefabs, variables and ordered collision rules. Copy a scene branch into a prefab to spawn its components and local hierarchy together. **Visual logic** displays nodes, typed connections and node property forms. Choose **Create graph from gameplay** to convert a game to an editable graph.
- **Scene text** adds a label to an entity or creates a text object. Select a game variable and write `{value}` in the label to show its live value.
- **Timeline** creates keyframes and clips without editing the base pose during scrubbing. **Asset manager** and **Audio** import local media, preview it and assign it to the project.
- Changes autosave to IndexedDB. **Export** downloads a portable project for either editor. **Export game HTML** downloads a standalone player.

## Verify

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
pnpm benchmark
pnpm benchmark:render
```

The [architecture](docs/architecture.md), [format and compatibility](docs/format.md) and [ADRs](docs/adr) describe the shared boundaries and decisions. The scene is limited to one authored entry scene. The controls target desktop keyboard and pointer input. Editor data is browser-local, so the portable file is the backup. Installations use pinned dependency versions in the lockfile. See [third-party software and asset provenance](docs/third-party.md).
