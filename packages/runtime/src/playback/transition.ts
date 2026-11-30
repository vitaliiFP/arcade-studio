export type PlaybackMode = 'Editing' | 'Playing' | 'Paused' | 'Finished';
export type PlaybackEvent = 'play' | 'restart' | 'pause' | 'resume' | 'stop' | 'finished' | 'window-blur' | 'hidden';

export interface PlaybackTransition {
  readonly mode: PlaybackMode;
  readonly world: 'keep' | 'replace' | 'clear';
  readonly clock: 'start' | 'stop';
  readonly clearInput: boolean;
}

const play: PlaybackTransition = Object.freeze({ mode: 'Playing', world: 'replace', clock: 'start', clearInput: true });
const pause: PlaybackTransition = Object.freeze({ mode: 'Paused', world: 'keep', clock: 'stop', clearInput: true });
const resume: PlaybackTransition = Object.freeze({ mode: 'Playing', world: 'keep', clock: 'start', clearInput: false });
const stop: PlaybackTransition = Object.freeze({ mode: 'Editing', world: 'clear', clock: 'stop', clearInput: true });
const finished: PlaybackTransition = Object.freeze({ mode: 'Finished', world: 'keep', clock: 'stop', clearInput: true });

export function transitionPlayback(mode: PlaybackMode, event: PlaybackEvent): PlaybackTransition | undefined {
  switch (event) {
    case 'play': return mode === 'Editing' ? play : undefined;
    case 'restart': return mode !== 'Editing' ? play : undefined;
    case 'pause':
    case 'hidden':
    case 'window-blur': return mode === 'Playing' ? pause : undefined;
    case 'resume': return mode === 'Paused' ? resume : undefined;
    case 'stop': return mode !== 'Editing' ? stop : undefined;
    case 'finished': return mode === 'Playing' ? finished : undefined;
  }
}
