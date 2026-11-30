import { PlaybackController, type ClockPort, type GameWorld } from '@arcade/runtime';
import { notifyObservers } from '../store/notify-observers';

export class Playback extends PlaybackController {
  private readonly listeners: Set<() => void>;

  constructor(clock: ClockPort, paint: (world: GameWorld | undefined) => void) {
    const listeners = new Set<() => void>();
    super(clock, paint, () => notifyObservers(listeners));
    this.listeners = listeners;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  override dispose() {
    this.listeners.clear();
    super.dispose();
  }
}
