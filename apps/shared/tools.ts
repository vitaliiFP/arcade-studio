import { mountAudio } from './audio-panel';
import { exportStandalone } from './standalone';
import { mountTimeline } from './timeline-panel';
import { mountLogic } from './graph-panel';
import { mountAssetsAndHierarchy } from './asset-panel';
import { createBreakoutProject, createDemoProject, getEntity, type Actor, type EditCommand } from '@arcade/core';
import type { CommandResult, StudioSession } from '@arcade/editor';
import { gameSchema } from './game-schema';
import { deserializeProject, downloadFile, portableLimit, serializeProject } from './portable';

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
  file.onchange = async () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    try {
      if (selected.size > portableLimit) throw new Error('Project files are limited to 12 MB.');
      const incoming = await deserializeProject(await selected.text());
      if (!await session.importProject(incoming)) throw new Error(session.documents?.getSnapshot().message || 'The project could not be opened.');
      report('');
    } catch (error) { report(error instanceof Error ? error.message : 'The project could not be opened.'); }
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

  const panel = document.createElement('details');
  panel.className = 'tool-panel';
  const summary = document.createElement('summary');
  summary.textContent = 'Game configuration';
  panel.append(summary);
  const fields = document.createElement('div');
  fields.className = 'tool-fields';
  panel.append(fields);
  const inspector = viewport.closest('.workspace')?.querySelector<HTMLElement>('.inspector');
  inspector?.append(panel);
  const extras = inspector ? [mountAssetsAndHierarchy(inspector, session, report), mountLogic(inspector, session, report), mountTimeline(inspector, session, report), mountAudio(inspector, session, report)] : [];
  let lastActor: Actor | undefined;
  let lastEntity: string | undefined;
  let lastGame: ReturnType<StudioSession['getSnapshot']>['project']['game'];

  const updatePanel = () => {
    const { project, selectedEntityIds } = session.getSnapshot();
    const game = project.game;
    const id = selectedEntityIds[0];
    const actor = id && game && Object.hasOwn(game.actors, id) ? game.actors[id] : undefined;
    if (lastActor === actor && lastEntity === id && lastGame === game) return;
    lastActor = actor;
    lastEntity = id;
    lastGame = game;
    fields.replaceChildren();
    if (!game) return;
    const name = id ? getEntity(project.scenes[0], id)?.name : undefined;
    if (name) {
      const heading = document.createElement('strong');
      heading.textContent = name;
      fields.append(heading);
    }
    const numberField = (label: string, value: number, create: (n: number) => Actor) => {
      const container = document.createElement('label');
      container.className = 'field';
      container.textContent = label;
      const input = document.createElement('input');
      input.type = 'number';
      input.step = 'any';
      input.value = String(value);
      input.onchange = () => {
        const change: EditCommand = { type: 'game.update', game: { ...game, actors: { ...game.actors, [id!]: create(input.valueAsNumber) } } };
        const response = session.dispatch(change);
        if (!response.ok) input.value = String(value);
        result(response);
      };
      container.append(input);
      fields.append(container);
    };
    const { movement, shooting, spawn } = actor ?? {};
    if (movement) numberField('Movement speed', movement.speed, (speed) => ({ ...actor, movement: { ...movement, speed } }));
    if (shooting) numberField('Shot cooldown', shooting.cooldown, (cooldown) => ({ ...actor, shooting: { ...shooting, cooldown } }));
    if (spawn) numberField('Spawn interval', spawn.interval, (interval) => ({ ...actor, spawn: { ...spawn, interval } }));

    const config = document.createElement('textarea');
    config.setAttribute('aria-label', 'Gameplay JSON');
    config.rows = 12;
    config.value = JSON.stringify(game, null, 2);
    const advanced = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = 'Actors, prefabs, variables and rules';
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.textContent = 'Apply gameplay';
    apply.onclick = () => {
      try {
        const data = gameSchema.parse(JSON.parse(config.value));
        result(session.dispatch({ type: 'game.update', game: data }));
      } catch (error) { report(error instanceof Error ? error.message.split('\n')[0]! : 'Invalid game configuration.'); }
    };
    advanced.append(title, config, apply);
    fields.append(advanced);
  };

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
    panel.hidden = !isEditing;
    updatePanel();
  };
  const unsubscribers = [session.subscribe(update), session.documents?.subscribe(update), session.playback?.subscribe(update)];
  update();
  return () => {
    for (const unsubscribe of unsubscribers) unsubscribe?.();
    for (const remove of extras) remove();
    toolbar.remove();
    file.remove();
    hud.remove();
    overlay.remove();
    panel.remove();
  };
}
