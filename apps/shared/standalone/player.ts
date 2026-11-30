import type { Project } from '@arcade/core';
import { GameWorld, PlaybackController, playbackCue, type PlaybackStatus } from '@arcade/runtime';
import { createAudioOutput } from '../playback/audio';
import { connectPlaybackInput } from '../playback/input';
import { createCanvasRenderer } from './canvas';

const project = JSON.parse(document.getElementById('project')!.textContent!) as Project;
const canvas = document.querySelector('canvas')!;
const hud = document.getElementById('hud')!;
const button = document.querySelector('button')!;
const draw = createCanvasRenderer(canvas, project);
const audio = createAudioOutput();
let previous: PlaybackStatus | undefined;
const preview = new GameWorld(project);
const paint = (world: GameWorld | undefined, state: PlaybackStatus) => {
  draw((world ?? preview).view());
  const cue = playbackCue(project.audio, state, previous);
  if (cue) audio.play(cue);
  if (state.mode === 'Editing' || state.mode === 'Paused') audio.release();
  previous = state;
  const score = state.hud ?? (state.mode === 'Editing' ? preview.hud : undefined);
  const mode = state.mode === 'Editing' ? 'Ready' : state.mode;
  const message = state.message || (state.mode === 'Editing' ? preview.error : '');
  const next = message || `${score ? `${score.name} ${score.value} · ` : ''}${mode}`;
  if (hud.textContent !== next) hud.textContent = next;
  button.textContent = state.mode === 'Editing' ? 'Start game' : state.mode === 'Paused' ? 'Resume' : 'Restart';
};
const playback = new PlaybackController({
  request: requestAnimationFrame.bind(window), cancel: cancelAnimationFrame.bind(window),
}, paint);
button.onclick = () => {
  if (playback.editing) playback.play(project);
  else if (playback.mode === 'Paused') playback.resume();
  else playback.restart();
  if (playback.mode === 'Playing') canvas.focus();
};
const disconnectInput = connectPlaybackInput(canvas, playback);
window.addEventListener('pagehide', (event) => {
  if (event.persisted) { playback.hidePage(); return; }
  disconnectInput();
  playback.dispose();
  audio.release();
});
paint(undefined, playback.getSnapshot());
