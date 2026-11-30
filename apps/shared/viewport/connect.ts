import { connectPlaybackInput } from '../playback/input';
import type { StudioSession } from '@arcade/editor';

export function connectViewport(host: HTMLElement, session: StudioSession, showError: (message: string) => void) {
  const disconnectInput = session.playback && connectPlaybackInput(host, session.playback);
  let cancelled = false;
  let disconnect: (() => void) | undefined;
  void import('@arcade/renderer-pixi').then(async ({ mountPixi }) => {
    if (cancelled) return;
    const renderer = await mountPixi(host, {
      select: (id) => session.select(id),
      previewTransform: (id, transform) => session.previewTransform(id, transform),
      transform: (id, transform) => {
        const result = session.transform(id, transform);
        showError(result.ok ? '' : result.message);
      },
    });
    if (cancelled) renderer.dispose();
    else disconnect = session.attachRenderer(renderer, () => showError('The scene canvas stopped. You can still edit through the hierarchy and inspector.'));
  }).catch(() => {
    if (!cancelled) showError('The scene canvas could not start. Use the hierarchy and inspector to edit.');
  });
  return () => {
    cancelled = true;
    disconnect?.();
    disconnectInput?.();
  };
}
