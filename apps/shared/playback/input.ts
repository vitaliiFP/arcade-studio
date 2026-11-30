import { gameKeys, type Key } from '@arcade/core';
import type { PlaybackController } from '@arcade/runtime';

export function connectPlaybackInput(host: HTMLElement, playback: PlaybackController) {
  const onKey = (event: KeyboardEvent) => {
    if (playback.mode !== 'Playing' || !(event.target instanceof HTMLCanvasElement)) return;
    if (!gameKeys.includes(event.code as Key)) return;
    event.preventDefault();
    playback.key(event.code as Key, event.type === 'keydown');
  };
  const clear = () => playback.clear();
  const onBlur = () => playback.loseWindowFocus();
  const onVisibility = () => { if (document.hidden) playback.hidePage(); };
  host.addEventListener('keydown', onKey);
  host.addEventListener('keyup', onKey);
  host.addEventListener('focusout', clear);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    host.removeEventListener('keydown', onKey);
    host.removeEventListener('keyup', onKey);
    host.removeEventListener('focusout', clear);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
