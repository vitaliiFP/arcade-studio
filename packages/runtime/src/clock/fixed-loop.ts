import { fixedStep } from '../simulation/step';

export interface ClockPort {
  request(callback: (timeMs: number) => void): number;
  cancel(handle: number): void;
}

export class FixedLoop {
  private handle: number | undefined;
  private timestamp: number | undefined;
  private accumulator = 0;
  constructor(private readonly clock: ClockPort, private readonly step: () => boolean, private readonly paint: () => void) {}

  start() {
    if (this.handle === undefined) this.handle = this.clock.request(this.frame);
  }

  stop() {
    if (this.handle !== undefined) this.clock.cancel(this.handle);
    this.handle = this.timestamp = undefined;
    this.accumulator = 0;
  }

  private frame = (timestamp: number) => {
    this.handle = undefined;
    const duration = this.timestamp === undefined ? 0 : Math.min(0.1, Math.max(0, (timestamp - this.timestamp) / 1000));
    this.timestamp = timestamp;
    this.accumulator += duration;
    for (let i = 0; this.accumulator >= fixedStep && i < 8; i++) {
      this.accumulator -= fixedStep;
      if (!this.step()) { this.paint(); this.stop(); return; }
    }
    this.accumulator %= fixedStep;
    this.paint();
    this.start();
  };
}
