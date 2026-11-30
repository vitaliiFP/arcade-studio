import type { Project } from '@arcade/core';
import { downloadFile } from '../persistence/portable';

export async function exportStandalone(project: Project) {
  const { default: source } = await import('virtual:arcade-player');
  const encoded = JSON.stringify(project).replace(/</g, '\\u003c');
  const player = source.replace(/<\/script/gi, '<\\/script');
  downloadFile(`${project.id}-game.html`, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Arcade Studio game</title><style>
:root{color-scheme:dark;font-family:system-ui;background:#0a1118;color:#e2eaf0}
body{margin:0;min-height:100vh;display:grid;place-items:center}
main{width:min(94vw,1000px);display:grid;gap:12px}
canvas{width:100%;max-height:76vh;object-fit:contain;background:#0e1822;border:1px solid #425666}
canvas:focus-visible{outline:2px solid #abffdf}button{font:inherit;padding:8px 14px;justify-self:start}
</style></head><body><main><button>Start game</button><output role="status" id="hud">Ready</output>
<canvas tabindex="0" aria-label="Game canvas"></canvas><small>Arrow keys move. Space triggers the configured action.</small></main>
<script id="project" type="application/json">${encoded}</script><script>${player}</script></body></html>`, 'text/html');
}
