export interface Point { readonly x: number; readonly y: number }

type Size = { readonly width: number; readonly height: number };

export function viewportPose(viewport: Size, scene: Size, zoom: number, pan?: Point) {
  const fit = Math.max(0.01, Math.min((viewport.width - 48) / scene.width, (viewport.height - 60) / scene.height, 1.5));
  const scale = fit * zoom;
  return {
    scale,
    x: (viewport.width - scene.width * scale) / 2 + (pan?.x ?? 0),
    y: (viewport.height - scene.height * scale) / 2 + (pan?.y ?? 0),
  };
}
