import { getEntity, type ImageAsset } from '@arcade/core';
import type { CommandResult, StudioSession } from '@arcade/editor';
import { button, collapsible, element, label, select } from '../../ui/widgets';

const mime = ['image/png', 'image/jpeg', 'image/webp'];
const fileLimit = 2 * 1024 * 1024;
async function readImage(file: File): Promise<ImageAsset> {
  if (!mime.includes(file.type) || file.size > fileLimit || file.size === 0) throw new Error('Choose a PNG, JPEG or WebP image under 2 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width > 4096 || bitmap.height > 4096) throw new Error('Image dimensions must be at most 4096 × 4096.');
  } finally { bitmap.close(); }
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return { name: file.name.slice(0, 128), url };
}

export function mountAssetsAndHierarchy(host: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const assets = collapsible('Asset manager');
  const hierarchy = collapsible('Entity actions');
  host.append(hierarchy.panel, assets.panel);
  const file = element('input');
  file.type = 'file';
  file.accept = mime.join(',');
  file.hidden = true;
  file.setAttribute('aria-label', 'Upload sprite image');
  const search = element('input');
  search.type = 'search';
  search.placeholder = 'Search sprites';
  const items = element('ul', '', 'asset-results');
  const displayResult = (result: CommandResult) => report(result.ok ? '' : result.message);
  let mounted = true;

  file.onchange = async () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    try {
      const image = await readImage(selected);
      if (mounted) displayResult(session.addAsset(image));
    } catch (error) {
      if (mounted) report(error instanceof Error ? error.message : 'The image could not be read.');
    }
  };
  assets.content.append(button('Upload image', () => file.click()), file, label('Find an asset', search), items);
  const drawAssets = () => {
    const { project, selectedEntityIds } = session.getSnapshot();
    const scene = project.scenes[0];
    const selected = selectedEntityIds[0];
    const query = search.value.trim().toLowerCase();
    items.replaceChildren();
    for (const id of project.assets) {
      const image = project.images?.[id];
      const name = image?.name ?? id;
      if (query && !name.toLowerCase().includes(query)) continue;
      const row = element('li', '', 'asset-result');
      if (image) {
        const preview = element('img');
        preview.src = image.url;
        preview.alt = '';
        preview.loading = 'lazy';
        row.append(preview);
      }
      const usages = Object.values(scene.entities).filter(({ components }) => components[1]?.assetId === id).length +
        Object.values(project.game?.prefabs ?? {}).filter(({ sprite }) => sprite.assetId === id).length;
      row.append(element('strong', name), element('small', `${usages} uses`), button('Add to scene', () => displayResult(session.add(id))));
      if (selected) row.append(button('Apply sprite', () => displayResult(session.dispatch({
        type: 'entity.sprite', sceneId: scene.id, entityId: selected, assetId: id,
      }))));
      if (image && !usages) row.append(button('Remove image', () => displayResult(session.dispatch({ type: 'asset.remove', id }))));
      items.append(row);
    }
  };
  search.oninput = drawAssets;
  const drawHierarchy = () => {
    const { project, selectedEntityIds } = session.getSnapshot();
    const scene = project.scenes[0];
    const id = selectedEntityIds[0];
    const entity = id && getEntity(scene, id);
    hierarchy.content.replaceChildren();
    if (!entity) { hierarchy.content.append(element('p', 'Select an entity first.', 'tool-note')); return; }
    const parent = Object.values(scene.entities).find(({ childrenIds }) => childrenIds.includes(entity.id));
    const parentPicker = select([['', 'Scene root'], ...Object.values(scene.entities).filter(({ id }) => id !== entity.id)
      .map(({ id, name }) => [id, name] as const)], parent?.id);
    parentPicker.onchange = () => displayResult(session.dispatch({ type: 'entity.reparent', sceneId: scene.id, entityId: entity.id, parentId: parentPicker.value || null }));
    const reorder = (offset: -1 | 1) => displayResult(session.dispatch({ type: 'entity.reorder', sceneId: scene.id, entityId: entity.id, offset }));
    hierarchy.content.append(button('Duplicate entity', () => displayResult(session.duplicate(entity.id))),
      button('Delete entity', () => displayResult(session.dispatch({ type: 'entity.delete', sceneId: scene.id, entityId: entity.id }))),
      button('Move earlier', () => reorder(-1)), button('Move later', () => reorder(1)), label('Parent', parentPicker));
  };
  let previous = session.getSnapshot();
  const update = () => {
    const editing = session.playback?.editing !== false;
    assets.panel.hidden = hierarchy.panel.hidden = !editing;
    const next = session.getSnapshot();
    if (next.project !== previous.project || next.selectedEntityIds[0] !== previous.selectedEntityIds[0]) {
      previous = next;
      drawHierarchy();
      drawAssets();
    }
  };
  const one = session.subscribe(update);
  const two = session.playback?.subscribe(update);
  drawHierarchy();
  drawAssets();
  return () => { mounted = false; one(); two?.(); assets.panel.remove(); hierarchy.panel.remove(); };
}
