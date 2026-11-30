import { gameKeys, type Key } from '@arcade/core';
import type { StudioSession } from '@arcade/editor';

export function connectViewport(host: HTMLElement, session: StudioSession, showError: (message: string) => void) {
  const playback = session.playback;
  const onKey = (event: KeyboardEvent) => {
    if (playback?.mode !== 'Playing' || !(event.target instanceof HTMLCanvasElement)) return;
    if (!gameKeys.includes(event.code as Key)) return;
    event.preventDefault();
    playback.key(event.code as Key, event.type === 'keydown');
  };
  const clear = () => playback?.clear();
  const onVisibility = () => { if (document.hidden) playback?.pause(); };
  host.addEventListener('keydown', onKey);
  host.addEventListener('keyup', onKey);
  host.addEventListener('focusout', clear);
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', onVisibility);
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
    host.removeEventListener('keydown', onKey);
    host.removeEventListener('keyup', onKey);
    host.removeEventListener('focusout', clear);
    window.removeEventListener('blur', clear);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
