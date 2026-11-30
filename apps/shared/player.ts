import { gameKeys, type Key, type Project } from '@arcade/core';
import { GameWorld, FixedLoop } from '@arcade/runtime';
import { art, palettes } from '@arcade/renderer-pixi/art';

const project = JSON.parse(document.getElementById('project')!.textContent!) as Project;
const canvas = document.querySelector('canvas')!;
const hud = document.getElementById('hud')!;
const restart = document.querySelector('button')!;
const context = canvas.getContext('2d')!;
const input = new Set<Key>();
const images = new Map<string, HTMLImageElement>();
for (const [id, resource] of Object.entries(project.images ?? {})) {
  const image = new Image();
  image.src = resource.url;
  images.set(id, image);
}
canvas.width = project.settings.width;
canvas.height = project.settings.height;
context.imageSmoothingEnabled = false;
let world = new GameWorld(project);
let lastScore: number | boolean | undefined;
let lastMode: string | undefined;
let audio: HTMLAudioElement | undefined;
let mode: 'Ready' | 'Playing' | 'Paused' | 'Finished' = 'Ready';
function draw() {
  context.resetTransform();
  context.fillStyle = '#0e1822';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < 80; index++) {
    context.fillStyle = index % 7 ? '#273e53' : '#7094b2';
    context.fillRect((index * 223 + 97) % canvas.width, (index * 113 + index * index * 7) % canvas.height, 1, 1);
  }
  const frame = world.view();
  for (const object of frame.objects) {
    context.setTransform(...object.matrix);
    const { size, opacity, assetId } = object.sprite;
    context.globalAlpha = opacity;
    const image = images.get(assetId);
    if (image?.complete && image.naturalWidth) {
      context.drawImage(image, -size.x / 2, -size.y / 2, size.x, size.y);
    } else {
      const builtIn = Object.hasOwn(art, assetId) ? assetId as keyof typeof art : 'beacon';
      const rows = art[builtIn];
      const colors: Readonly<Record<string, number>> = palettes[builtIn];
      const pixelWidth = size.x / rows[0]!.length;
      const pixelHeight = size.y / rows.length;
      rows.forEach((row, y) => [...row].forEach((pixel, x) => {
        const color = colors[pixel];
        if (color === undefined) return;
        context.fillStyle = '#' + color.toString(16).padStart(6, '0');
        context.fillRect(x * pixelWidth - size.x / 2, y * pixelHeight - size.y / 2, pixelWidth + .02, pixelHeight + .02);
      }));
    }
    context.globalAlpha = 1;
  }
  for (const { matrix, text } of frame.labels) {
    context.setTransform(...matrix);
    context.font = `${text.fontSize}px system-ui, sans-serif`;
    context.textAlign = text.align;
    context.textBaseline = 'middle';
    context.fillStyle = text.color;
    context.globalAlpha = text.opacity;
    const lines = text.content.split('\n');
    lines.forEach((line, index) => context.fillText(line, 0, (index - (lines.length - 1) / 2) * text.fontSize * 1.25));
    context.globalAlpha = 1;
  }
  const score = world.hud;
  const cue = mode === 'Finished' && lastMode !== 'Finished' ? project.audio?.finish
    : mode === 'Playing' && lastMode === 'Playing' && score?.value !== lastScore ? project.audio?.score : undefined;
  if (cue && project.audio?.sounds[cue]) {
    audio?.pause();
    audio = new Audio(project.audio.sounds[cue].url);
    void audio.play().catch(() => {});
  }
  lastScore = score?.value;
  lastMode = mode;
  const next = world.error || `${score ? `${score.name} ${score.value} · ` : ''}${mode}`;
  if (hud.textContent !== next) hud.textContent = next;
}
const loop = new FixedLoop({ request: requestAnimationFrame.bind(window), cancel: cancelAnimationFrame.bind(window) }, () => {
  world.step(input);
  if (world.finished) mode = 'Finished';
  return !world.finished;
}, draw);
restart.onclick = () => {
  loop.stop();
  input.clear();
  if (mode !== 'Paused') world = new GameWorld(project);
  mode = 'Playing';
  canvas.focus();
  draw();
  loop.start();
  restart.textContent = 'Restart';
};
const pause = () => {
  if (mode !== 'Playing') return;
  mode = 'Paused';
  input.clear();
  loop.stop();
  restart.textContent = 'Resume';
  draw();
};
const onKey = (event: KeyboardEvent) => {
  if (mode !== 'Playing' || !gameKeys.includes(event.code as Key)) return;
  event.preventDefault();
  if (event.type === 'keydown') input.add(event.code as Key);
  else input.delete(event.code as Key);
};
canvas.addEventListener('keydown', onKey);
canvas.addEventListener('keyup', onKey);
canvas.addEventListener('blur', () => input.clear());
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
draw();
