import { mountSpriteFields } from '../features/inspector/sprite-fields';
import { mountEntityActions } from '../features/hierarchy/entity-actions';
import { mountTextPanel } from '../features/text/text-panel';
import { mountGamePanel } from '../features/gameplay/game-panel';
import { mountAudio } from '../features/audio/audio-panel';
import { exportStandalone } from '../standalone/export';
import { mountTimeline } from '../features/timeline/timeline-panel';
import { mountLogic } from '../features/logic/graph-panel';
import { mountAssetPanel } from '../features/assets/asset-panel';
import { createBreakoutProject, createDemoProject } from '@arcade/core';
import type { CommandResult, StudioSession } from '@arcade/editor';
import { deserializeProject, downloadFile, portableLimit, serializeProject } from '../persistence/portable';

export function mountTools(host: HTMLElement, viewport: HTMLElement, session: StudioSession, report: (message: string) => void) {
  const toolbar = document.createElement('div');
  toolbar.className = 'project-tools';
  host.append(toolbar);
  const addButton = (label: string, invoke: () => void) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = invoke;
    toolbar.append(button);
    return button;
  };
  const focusGame = () => viewport.querySelector('canvas')?.focus();
  const result = (value: CommandResult) => report(value.ok ? '' : value.message);
  const play = addButton('Play', () => { result(session.play()); focusGame(); });
  const pause = addButton('Pause', () => {
    if (session.playback?.mode === 'Paused') { session.playback.resume(); focusGame(); }
    else session.playback?.pause();
  });
  const stop = addButton('Stop', () => session.playback?.stop());
  const restart = addButton('Restart', () => { session.playback?.restart(); focusGame(); });
  const save = addButton('Save', () => { void session.save(); });
  const reload = addButton('Reload saved', () => {
    const state = session.documents?.getSnapshot().state;
    const discard = state === 'Conflict' || state === 'Error';
    if (discard && !window.confirm('Discard the current unsaved edits and reload the saved version?')) return;
    void session.reload(discard);
  });
  const exportProject = addButton('Export', () => {
    const project = session.getSnapshot().project;
    downloadFile(`${project.id}.arcade.json`, serializeProject(project), 'application/json');
  });
  const standalone = addButton('Export game HTML', () => {
    void exportStandalone(session.getSnapshot().project).catch((error: unknown) => {
      report(error instanceof Error ? error.message : 'The standalone export failed.');
    });
  });
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.setAttribute('aria-label', 'Import project file');
  file.hidden = true;
  host.append(file);
  const importProject = addButton('Import', () => file.click());
  let openIntent = 0;
  file.onchange = async () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    const intent = ++openIntent;
    const revision = session.documentVersion;
    const current = () => intent === openIntent && revision === session.documentVersion;
    try {
      if (selected.size > portableLimit) throw new Error('Project files are limited to 12 MB.');
      const incoming = await deserializeProject(await selected.text());
      if (!current()) return;
      const opened = await session.importProject(incoming);
      if (intent !== openIntent) return;
      if (!opened) throw new Error(session.documents?.getSnapshot().message || 'The project could not be opened.');
      report('');
    } catch (error) {
      if (current()) report(error instanceof Error ? error.message : 'The project could not be opened.');
    }
  };

  const hud = document.createElement('div');
  hud.className = 'game-hud';
  hud.setAttribute('role', 'status');
  hud.setAttribute('aria-label', 'Game status');
  viewport.append(hud);
  const overlay = document.createElement('div');
  overlay.className = 'game-overlay';
  const overlayTitle = document.createElement('strong');
  overlay.append(overlayTitle);
  const overlayButton = document.createElement('button');
  overlayButton.type = 'button';
  overlayButton.textContent = 'Play again';
  overlayButton.onclick = () => { session.playback?.restart(); focusGame(); };
  overlay.append(overlayButton);
  viewport.append(overlay);

  const examples = document.createElement('select');
  examples.setAttribute('aria-label', 'Open example project');
  examples.add(new Option('Open example…', ''));
  examples.add(new Option('Space Shooter', 'shooter'));
  examples.add(new Option('Breakout', 'breakout'));
  examples.onchange = async () => {
    const example = examples.value;
    examples.value = '';
    if (!example) return;
    ++openIntent;
    const incoming = example === 'breakout' ? createBreakoutProject() : createDemoProject();
    if (await session.importProject(incoming)) report('');
    else report(session.documents?.getSnapshot().message || 'The example could not be opened.');
  };
  const modePicker = document.createElement('select');
  modePicker.setAttribute('aria-label', 'Canvas tool');
  for (const [value, name] of [['move', 'Move'], ['rotate', 'Rotate'], ['scale', 'Scale']] as const) {
    modePicker.add(new Option(name, value));
  }
  modePicker.onchange = () => { viewport.dataset.transformTool = modePicker.value; };
  toolbar.append(examples, modePicker);
  const status = document.createElement('span');
  const saveMessage = document.createElement('span');
  saveMessage.className = 'save-state error';
  saveMessage.hidden = true;
  saveMessage.setAttribute('aria-live', 'polite');
  status.className = 'save-state';
  status.setAttribute('aria-label', 'Save status');
  toolbar.append(saveMessage, status);

  const inspector = viewport.closest('.workspace')?.querySelector<HTMLElement>('.inspector-tools');
  const extras = inspector ? [
    mountSpriteFields(inspector, session, report), mountGamePanel(inspector, session, report), mountEntityActions(inspector, session, report), mountAssetPanel(inspector, session, report),
    mountLogic(inspector, session, report), mountTimeline(inspector, session, report),
    mountAudio(inspector, session, report), mountTextPanel(inspector, session, report),
  ] : [];

  const update = () => {
    const documentStatus = session.documents?.getSnapshot();
    const state = session.playback?.getSnapshot();
    const isEditing = !state || state.mode === 'Editing';
    const studio = host.closest('.studio');
    studio?.classList.toggle('preview-mode', !isEditing);
    studio?.classList.toggle('document-busy', Boolean(session.documents?.busy));
    for (const area of studio?.querySelectorAll<HTMLElement>('.hierarchy, .inspector, .toolbar') ?? []) {
      area.inert = !isEditing || Boolean(session.documents?.busy);
    }
    const mode = state?.mode;
    play.disabled = !isEditing || Boolean(session.documents?.busy);
    pause.disabled = mode !== 'Paused' && mode !== 'Playing';
    pause.textContent = mode === 'Paused' ? 'Resume' : 'Pause';
    stop.disabled = restart.disabled = isEditing;
    save.disabled = Boolean(session.documents?.busy || documentStatus?.state === 'Conflict');
    reload.disabled = importProject.disabled = examples.disabled = !isEditing || Boolean(session.documents?.busy);
    modePicker.disabled = !isEditing;
    exportProject.disabled = standalone.disabled = Boolean(session.documents?.busy);
    status.textContent = documentStatus?.state ?? '';
    status.title = documentStatus?.message ?? '';
    const problem = documentStatus?.state === 'Conflict' || documentStatus?.state === 'Error';
    status.classList.toggle('error', problem);
    saveMessage.hidden = !problem;
    saveMessage.textContent = documentStatus?.message ?? '';
    hud.hidden = isEditing;
    hud.textContent = state?.hud ? `${state.hud.name} ${state.hud.value} · ${mode}` : mode ?? '';
    overlay.hidden = mode !== 'Finished';
    overlayTitle.textContent = state?.message || 'Game over';
  };
  const unsubscribers = [session.subscribe(update), session.documents?.subscribe(update), session.playback?.subscribe(update)];
  update();
  return () => {
    ++openIntent;
    for (const unsubscribe of unsubscribers) unsubscribe?.();
    for (const remove of extras) remove();
    toolbar.remove();
    file.remove();
    hud.remove();
    overlay.remove();
  };
}
