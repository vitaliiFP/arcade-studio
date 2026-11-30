import type { AudioSettings } from '@arcade/core';
import type { PlaybackStatus } from './controller';

export function playbackCue(settings: AudioSettings | undefined, next: PlaybackStatus, previous?: PlaybackStatus): string | undefined {
  const finished = next.mode === 'Finished' && previous?.mode !== 'Finished';
  const scored = next.mode === 'Playing' && previous?.mode === 'Playing' && next.hud?.value !== previous.hud?.value;
  const cue = finished ? settings?.finish : scored ? settings?.score : undefined;
  return cue ? settings?.sounds[cue]?.url : undefined;
}
