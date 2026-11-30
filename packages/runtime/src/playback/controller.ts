import type { Key, Project, Variable } from '@arcade/core';
import { FixedLoop, type ClockPort } from '../clock/fixed-loop';
import { GameWorld } from '../world/game-world';
import { transitionPlayback, type PlaybackEvent, type PlaybackMode } from './transition';

export interface PlaybackStatus {
  readonly mode: PlaybackMode;
  readonly hud?: { readonly name: string; readonly value: Variable };
  readonly message: string;
}

export class PlaybackController {
  private world?: GameWorld;
  private project?: Project;
  private readonly loop: FixedLoop;
  private readonly input = new Set<Key>();
  private status: PlaybackStatus = { mode: 'Editing', message: '' };
  private disposed = false;

  constructor(
    clock: ClockPort,
    private readonly paint: (world: GameWorld | undefined, status: PlaybackStatus) => void,
    private readonly onStatusChange?: () => void,
  ) {
    this.loop = new FixedLoop(clock, () => {
      this.world?.step(this.input);
      return !this.world?.finished;
    }, () => {
      if (this.world?.finished) this.dispatch('finished');
      else this.publish(this.mode);
    });
  }

  getSnapshot = () => this.status;
  get mode() { return this.status.mode; }
  get view() { return this.world; }
  get editing() { return this.mode === 'Editing'; }

  play(project: Project) { this.dispatch('play', project); }
  restart() { this.dispatch('restart'); }
  pause() { this.dispatch('pause'); }
  resume() { this.dispatch('resume'); }
  stop() { this.dispatch('stop'); }
  loseWindowFocus() { this.dispatch('window-blur'); }
  hidePage() { this.dispatch('hidden'); }

  key(key: Key, pressed: boolean) {
    if (this.disposed || this.mode !== 'Playing') return;
    if (pressed) this.input.add(key);
    else this.input.delete(key);
  }

  clear() { this.input.clear(); }

  dispose() {
    this.disposed = true;
    this.loop.stop();
    this.input.clear();
    this.world = this.project = undefined;
  }

  private dispatch(event: PlaybackEvent, project = this.project) {
    const transition = transitionPlayback(this.mode, event);
    if (this.disposed || !transition) return;
    if (transition.world === 'replace') {
      if (!project) return;
      const world = new GameWorld(project);
      this.loop.stop();
      this.project = project;
      this.world = world;
    } else if (transition.world === 'clear') {
      this.world = this.project = undefined;
    }
    const next = this.world?.finished ? transitionPlayback(transition.mode, 'finished') ?? transition : transition;
    if (next.clearInput) this.input.clear();
    if (next.clock === 'start') this.loop.start();
    else this.loop.stop();
    this.publish(next.mode);
  }

  private publish(mode: PlaybackMode) {
    const hud = this.world?.hud;
    const message = this.world?.error ?? '';
    const changed = this.status.mode !== mode || this.status.message !== message ||
      this.status.hud?.name !== hud?.name || this.status.hud?.value !== hud?.value;
    if (changed) this.status = { mode, hud: hud && hud.value !== undefined ? { name: hud.name, value: hud.value } : undefined, message };
    const published = this.status;
    this.paint(this.world, published);
    if (!this.disposed && changed && this.status === published) this.onStatusChange?.();
  }
}
