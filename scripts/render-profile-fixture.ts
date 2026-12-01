import type { RenderFrame, RenderObject } from '../packages/editor/src';
import { mountPixi } from '../packages/renderer-pixi/src';

const settings = { width: 1200, height: 680 };
const sprite = { type: 'sprite', assetId: 'beacon', opacity: 1, size: { x: 8, y: 8 } } as const;
const host = document.body;
const resolution = window.devicePixelRatio;
const frames = (callback: FrameRequestCallback) => requestAnimationFrame(callback);
const nextFrame = () => new Promise<number>(frames);

async function profile(count: number, warmup: number, duration: number) {
  let frame: RenderFrame;
  const renderer = await mountPixi(host, {
    select() {},
    previewTransform: () => frame,
    transform() {},
  });
  const canvas = host.querySelector('canvas')!;
  const backend = canvas.getContext('webgl2') ? 'WebGL2' : canvas.getContext('webgl') ? 'WebGL1' : 'Canvas2D';
  const ids = Array.from({ length: count }, (_, index) => 'sprite-' + index);
  const place = (index: number, elapsed: number): RenderObject => ({
    id: ids[index]!, sprite, selected: false,
    matrix: [1, 0, 0, 1, ((index * 71 + elapsed * .04) % 1180) + 10, (index * 113 % 660) + 10],
    parentMatrix: [1, 0, 0, 1, 0, 0],
  });
  const draw = (elapsed: number) => {
    frame = { source: 'runtime', settings, labels: [], objects: ids.map((_, index) => place(index, elapsed)) };
    renderer.present(frame);
  };

  try {
    const start = await nextFrame();
    let previous = start;
    let now = start;
    while (now - start < warmup) {
      draw(now - start);
      now = await nextFrame();
    }
    const measureStart = now;
    previous = now;
    const frameMs: number[] = [];
    const submitMs: number[] = [];
    while (now - measureStart < duration) {
      const cpuStart = performance.now();
      draw(now - start);
      submitMs.push(performance.now() - cpuStart);
      now = await nextFrame();
      frameMs.push(now - previous);
      previous = now;
    }
    return { count, backend, resolution, frameMs, submitMs };
  } finally { renderer.dispose(); }
}

Object.assign(window, { profileSprites: profile });
