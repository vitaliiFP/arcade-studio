import { Application, Container, Graphics, Matrix, Sprite as PixiSprite, Text, Texture } from 'pixi.js';
import type { RenderFrame, RendererPort, RenderLabel, SceneView } from '@arcade/editor';
import { drawGrid } from '../drawing/grid';
import { drawObject } from '../drawing/sprite';
import { viewportPose, type Point } from './coordinates';
import { projectGesture, type Tool, type Transform } from './gestures';

interface ViewportInteraction {
  select(id: string | null): void;
  previewTransform(id: string, transform: Transform): RenderFrame;
  transform(id: string, transform: Transform): void;
}

type PointerGesture =
  | { mode: 'pan'; pointer: number; start: Point; initial: Point }
  | { mode: Tool; pointer: number; start: Point; initial: Transform; target: SceneView; preview?: Transform };

export async function mountPixi(host: HTMLElement, interaction: ViewportInteraction): Promise<RendererPort> {
  const app = new Application();
  await app.init({
    width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight),
    resolution: window.devicePixelRatio || 1, background: 0x0a1118,
    autoDensity: true, antialias: true, autoStart: false, preference: ['webgl', 'canvas'],
  });

  const canvas = app.canvas;
  canvas.setAttribute('aria-label', 'Scene canvas');
  canvas.tabIndex = 0;
  const world = new Container();
  const grid = new Graphics();
  const caption = new Text({ text: '', style: { fontFamily: 'monospace', fontSize: 11, fill: 0x7e98a8 } });
  const spriteLayer = new Container();
  const textLayer = new Container();
  const worldMatrix = new Matrix();
  world.addChild(grid, caption, spriteLayer, textLayer);
  app.stage.addChild(world);
  host.append(canvas);

  const views = new Map<string, { node: Container; graphics: Graphics; image: PixiSprite; sprite?: RenderFrame['objects'][number]['sprite']; selected?: boolean; url?: string }>();
  const labels = new Map<string, { node: Container; text: Text; outline: Graphics; style?: RenderLabel['text']; selected?: boolean }>();
  const textures = new Map<string, { loading: HTMLImageElement; texture?: Texture }>();
  let frame: RenderFrame | undefined;
  let previousSettings: RenderFrame['settings'] | undefined;
  let disposed = false;
  let gesture: PointerGesture | undefined;
  let zoom = 1;
  const pan = { x: 0, y: 0 };

  const paint = () => {
    if (disposed || !frame) return;
    const viewport = { width: app.screen.width, height: app.screen.height };
    const pose = viewportPose(viewport, frame.settings, frame.source === 'runtime' ? 1 : zoom, frame.source === 'editor' ? pan : undefined);
    world.scale.set(pose.scale);
    world.position.set(pose.x, pose.y);
    caption.visible = frame.source === 'editor';
    app.render();
  };

  const screenPoint = (event: MouseEvent) => {
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };
  const worldPoint = ({ x, y }: Point) => ({ x: (x - world.x) / world.scale.x, y: (y - world.y) / world.scale.y });

  const begin = (event: PointerEvent) => {
    if (!frame || gesture || frame.source !== 'editor') return;
    const screen = screenPoint(event);
    if (event.button === 1 || (event.altKey && event.button === 0)) {
      event.preventDefault();
      gesture = { mode: 'pan', pointer: event.pointerId, start: screen, initial: { ...pan } };
    } else if (event.button === 0 && !frame.scrubbing) {
      const start = worldPoint(screen);
      const label = [...frame.labels].reverse().find((item) => {
        const view = labels.get(item.id);
        if (!view) return false;
        const { x, y } = new Matrix(...item.matrix).applyInverse(start);
        return view.text.getLocalBounds().containsPoint(x, y);
      });
      const target = label ?? [...frame.objects].reverse().find((object) => {
        const point = new Matrix(...object.matrix).applyInverse(start);
        return Math.abs(point.x) <= object.sprite.size.x / 2 && Math.abs(point.y) <= object.sprite.size.y / 2;
      });
      interaction.select(target?.id ?? null);
      if (target?.transform) {
        const tool = host.dataset.transformTool;
        const mode = tool === 'rotate' || tool === 'scale' ? tool : 'move';
        gesture = { mode, pointer: event.pointerId, start, initial: target.transform, target };
      }
    }
    if (gesture) canvas.setPointerCapture(event.pointerId);
  };

  const updateGesture = (event: PointerEvent) => {
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const screen = screenPoint(event);
    if (gesture.mode === 'pan') {
      pan.x = gesture.initial.x + screen.x - gesture.start.x;
      pan.y = gesture.initial.y + screen.y - gesture.start.y;
      paint();
    } else {
      const current = worldPoint(screen);
      if (!gesture.preview && Math.hypot(current.x - gesture.start.x, current.y - gesture.start.y) * world.scale.x < 3) return;
      const transform = projectGesture(gesture.mode, gesture.initial, gesture.target.parentMatrix, gesture.start, current);
      if (!transform) return;
      gesture.preview = transform;
      drawFrame(interaction.previewTransform(gesture.target.id, transform));
    }
  };

  const release = () => {
    const active = gesture;
    gesture = undefined;
    if (active && canvas.hasPointerCapture(active.pointer)) canvas.releasePointerCapture(active.pointer);
    return active;
  };
  const cancel = () => {
    const active = release();
    if (active && active.mode !== 'pan' && frame) drawFrame(frame);
  };
  const finish = (event: PointerEvent) => {
    if (event.pointerId !== gesture?.pointer) return;
    updateGesture(event);
    const active = release();
    if (active && active.mode !== 'pan' && active.preview && frame) {
      drawFrame(frame);
      interaction.transform(active.target.id, active.preview);
    }
  };
  const onCancel = (event: PointerEvent) => { if (event.pointerId === gesture?.pointer) cancel(); };
  const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && gesture) cancel(); };
  const onWheel = (event: WheelEvent) => {
    if (!frame || frame.source !== 'editor') return;
    event.preventDefault();
    if (gesture) return;
    const screen = screenPoint(event);
    const anchor = worldPoint(screen);
    const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? app.screen.height : 1;
    const next = Math.min(4, Math.max(0.25, zoom * Math.exp(-event.deltaY * multiplier * 0.0015)));
    const delta = world.scale.x * (next / zoom - 1);
    pan.x += (frame.settings.width / 2 - anchor.x) * delta;
    pan.y += (frame.settings.height / 2 - anchor.y) * delta;
    zoom = next;
    paint();
  };
  canvas.addEventListener('pointerdown', begin);
  canvas.addEventListener('pointermove', updateGesture);
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('lostpointercapture', onCancel);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKey);
  const resize = new ResizeObserver(() => {
    if (disposed) return;
    app.renderer.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
    paint();
  });
  resize.observe(host);

  function drawFrame(next: RenderFrame) {
    const keep = new Set(Object.values(next.images ?? {}).map(({ url }) => url));
    for (const [url, entry] of textures) {
      if (keep.has(url)) continue;
      entry.loading.onload = entry.loading.onerror = null;
      textures.delete(url);
      entry.texture?.destroy(true);
    }
    const textureFor = (url: string) => {
      if (textures.has(url)) return textures.get(url)?.texture;
      const loading = new Image();
      const entry: { loading: HTMLImageElement; texture?: Texture } = { loading };
      textures.set(url, entry);
      loading.onload = () => {
        if (disposed || textures.get(url) !== entry || !frame) return;
        if (loading.naturalWidth > 4096 || loading.naturalHeight > 4096) return;
        entry.texture = Texture.from(loading);
        for (const view of views.values()) if (view.url === url) view.sprite = undefined;
        drawFrame(frame);
      };
      loading.src = url;
    };
    if (previousSettings !== next.settings) {
      const { width, height } = next.settings;
      drawGrid(grid, width, height);
      caption.text = `0, 0   /   ${width} × ${height}`;
      caption.position.set(0, -20);
      previousSettings = next.settings;
    }
    const visible = new Set(next.objects.map(({ id }) => id));
    for (const [id, view] of views) {
      if (visible.has(id)) continue;
      views.delete(id);
      view.node.destroy({ children: true });
    }
    for (const [index, object] of next.objects.entries()) {
      let view = views.get(object.id);
      if (!view) {
        const node = new Container();
        const graphics = new Graphics();
        const image = new PixiSprite();
        image.anchor.set(.5);
        node.addChild(image, graphics);
        view = { node, graphics, image };
        views.set(object.id, view);
        spriteLayer.addChild(node);
      }
      if (spriteLayer.children[index] !== view.node) spriteLayer.setChildIndex(view.node, index);
      view.node.setFromMatrix(worldMatrix.set(...object.matrix));
      const url = next.images?.[object.sprite.assetId]?.url;
      if (view.sprite !== object.sprite || view.selected !== object.selected || view.url !== url) {
        const texture = url ? textureFor(url) : undefined;
        view.image.visible = Boolean(texture);
        view.image.texture = texture ?? Texture.EMPTY;
        if (texture) {
          view.image.width = object.sprite.size.x;
          view.image.height = object.sprite.size.y;
          view.image.alpha = object.sprite.opacity;
          view.image.tint = object.sprite.tint ?? 0xffffff;
        }
        drawObject(view.graphics, object, !texture);
        view.sprite = object.sprite;
        view.selected = object.selected;
        view.url = url;
      }
    }
    const visibleLabels = new Set(next.labels.map(({ id }) => id));
    for (const [id, view] of labels) {
      if (visibleLabels.has(id)) continue;
      labels.delete(id);
      view.node.destroy({ children: true });
    }
    for (const [index, label] of next.labels.entries()) {
      let view = labels.get(label.id);
      if (!view) {
        const node = new Container();
        const text = new Text({ text: '', style: { fontFamily: 'system-ui, sans-serif' } });
        const outline = new Graphics();
        node.addChild(text, outline);
        view = { node, text, outline };
        labels.set(label.id, view);
        textLayer.addChild(node);
      }
      if (textLayer.children[index] !== view.node) textLayer.setChildIndex(view.node, index);
      view.node.setFromMatrix(worldMatrix.set(...label.matrix));
      const { content, color, fontSize, opacity, align } = label.text;
      const previous = view.style;
      if (!previous || content !== previous.content || color !== previous.color || fontSize !== previous.fontSize ||
          opacity !== previous.opacity || align !== previous.align || view.selected !== label.selected) {
        view.text.text = content;
        view.text.style.fill = color;
        view.text.style.fontSize = fontSize;
        view.text.style.lineHeight = fontSize * 1.25;
        view.text.style.align = align;
        view.text.alpha = opacity;
        view.text.anchor.set(align === 'left' ? 0 : align === 'right' ? 1 : .5, .5);
        view.outline.clear();
        if (label.selected) {
          const { minX, minY, width, height } = view.text.getLocalBounds();
          view.outline.rect(minX - 5, minY - 5, width + 10, height + 10).stroke({ color: 0x65e6c4, alpha: .65, width: 1 });
        }
        view.style = label.text;
        view.selected = label.selected;
      }
    }
    paint();
  }

  return {
    present(next) {
      if (disposed) return;
      release();
      frame = next;
      drawFrame(next);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      resize.disconnect();
      release();
      canvas.removeEventListener('pointerdown', begin);
      canvas.removeEventListener('pointermove', updateGesture);
      canvas.removeEventListener('pointerup', finish);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('lostpointercapture', onCancel);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      views.clear();
      labels.clear();
      for (const { loading, texture } of textures.values()) {
        loading.onload = loading.onerror = null;
        texture?.destroy(true);
      }
      textures.clear();
      app.destroy({ removeView: true }, { children: true });
    },
  };
}
