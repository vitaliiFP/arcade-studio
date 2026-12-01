import { builtinThumbnail } from './builtin-thumbnail';
import { countSpriteUses } from '@arcade/core';
import { imageMimeTypes, readImageFile } from './read-image-file';
import type { CommandResult, StudioSession } from '@arcade/editor';
import { button, collapsible, element, label } from '../../ui/widgets';

export function mountAssetPanel(host: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const assets = collapsible('Asset manager');
  host.append(assets.panel);
  const file = element('input');
  file.type = 'file';
  file.accept = imageMimeTypes.join(',');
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
    const version = session.documentVersion;
    try {
      const image = await readImageFile(selected);
      if (!mounted) return;
      const result = session.addAsset(image, version);
      if (result.ok || result.code !== 'stale-document') displayResult(result);
    } catch (error) {
      if (mounted && version === session.documentVersion) report(error instanceof Error ? error.message : 'The image could not be read.');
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
      } else {
        const preview = builtinThumbnail(id);
        if (preview) row.append(preview);
      }
      const usages = countSpriteUses(project, id);
      row.append(element('strong', name), element('small', `${usages} ${usages === 1 ? 'use' : 'uses'}`), button('Add to scene', () => displayResult(session.add(id))));
      if (selected) row.append(button('Apply sprite', () => displayResult(session.dispatch({
        type: 'entity.sprite', sceneId: scene.id, entityId: selected, assetId: id,
      }))));
      if (image && !usages) row.append(button('Remove image', () => displayResult(session.dispatch({ type: 'asset.remove', id }))));
      items.append(row);
    }
  };
  search.oninput = drawAssets;
  let previous = session.getSnapshot();
  const update = () => {
    const editing = session.playback?.editing !== false;
    assets.panel.hidden = !editing;
    const next = session.getSnapshot();
    if (next.project !== previous.project || next.selectedEntityIds[0] !== previous.selectedEntityIds[0]) {
      previous = next;
      drawAssets();
    }
  };
  const one = session.subscribe(update);
  const two = session.playback?.subscribe(update);
  drawAssets();
  return () => { mounted = false; one(); two?.(); assets.panel.remove(); };
}
