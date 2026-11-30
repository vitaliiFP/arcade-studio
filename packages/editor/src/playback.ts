import { GameWorld, FixedLoop, type ClockPort } from '@arcade/runtime';
import type { Key, Project, Variable } from '@arcade/core';

export type PlaybackMode = 'Editing' | 'Playing' | 'Paused' | 'Finished';
export interface PlaybackStatus {
  readonly mode: PlaybackMode;
  readonly hud?: { readonly name: string; readonly value: Variable };
  readonly message: string;
}

export class Playback {
  private world?: GameWorld;
  private project?: Project;
  private readonly loop: FixedLoop;
  private readonly input = new Set<Key>();
  private status: PlaybackStatus = { mode: 'Editing', message: '' };
  private readonly listeners = new Set<() => void>();

  constructor(clock: ClockPort, private readonly paint: (world: GameWorld | undefined) => void) {
    this.loop = new FixedLoop(clock, () => {
      this.world?.step(this.input);
      return !this.world?.finished;
    }, () => {
      this.update(this.world?.finished ? 'Finished' : 'Playing');
      this.paint(this.world);
    });
  }
  getSnapshot = () => this.status;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  get mode() { return this.status.mode; }
  get view() { return this.world; }
  get editing() { return this.mode === 'Editing'; }
  play(project: Project) {
    if (!this.editing) return;
    this.project = project;
    this.restart();
  }
  restart() {
    if (!this.project) return;
    this.loop.stop();
    this.input.clear();
    this.world = new GameWorld(this.project);
    this.update(this.world.finished ? 'Finished' : 'Playing');
    this.paint(this.world);
    if (!this.world.finished) this.loop.start();
  }
  pause() {
    if (this.mode !== 'Playing') return;
    this.loop.stop();
    this.input.clear();
    this.update('Paused');
  }
  resume() {
    if (this.mode !== 'Paused') return;
    this.update('Playing');
    this.loop.start();
  }
  key(key: Key, pressed: boolean) {
    if (this.mode !== 'Playing') return;
    if (pressed) this.input.add(key);
    else this.input.delete(key);
  }
  clear() { this.input.clear(); }
  stop() {
    this.loop.stop();
    this.input.clear();
    this.world = this.project = undefined;
    this.update('Editing');
    this.paint(undefined);
  }
  dispose() {
    this.loop.stop();
    this.listeners.clear();
    this.input.clear();
    this.world = this.project = undefined;
  }

  private update(mode: PlaybackMode) {
    const hud = this.world?.hud;
    const message = this.world?.error ?? '';
    if (this.status.mode === mode && this.status.message === message &&
      this.status.hud?.name === hud?.name && this.status.hud?.value === hud?.value) return;
    this.status = { mode, hud: hud && hud.value !== undefined ? { name: hud.name, value: hud.value } : undefined, message };
    for (const listener of [...this.listeners]) listener();
  }
}
