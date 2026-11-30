import { fixedStep } from '../simulation/step';

export interface ClockPort {
  request(callback: (timeMs: number) => void): number;
  cancel(handle: number): void;
}

interface Run {
  handle?: number;
  timestamp?: number;
  accumulator: number;
}

export class FixedLoop {
  private run?: Run;
  constructor(private readonly clock: ClockPort, private readonly step: () => boolean, private readonly paint: () => void) {}

  start() {
    if (this.run) return;
    const run: Run = { accumulator: 0 };
    this.run = run;
    this.schedule(run);
  }

  stop() {
    const run = this.run;
    this.run = undefined;
    if (run?.handle !== undefined) this.clock.cancel(run.handle);
  }

  private schedule(run: Run) {
    run.handle = this.clock.request((time) => this.frame(run, time));
  }

  private frame(run: Run, timestamp: number) {
    if (this.run !== run) return;
    run.handle = undefined;
    const duration = run.timestamp === undefined ? 0 : Math.min(0.1, Math.max(0, (timestamp - run.timestamp) / 1000));
    run.timestamp = timestamp;
    run.accumulator += duration;
    for (let i = 0; run.accumulator >= fixedStep && i < 8; i++) {
      run.accumulator -= fixedStep;
      const more = this.step();
      if (this.run !== run) return;
      if (!more) { this.stop(); this.paint(); return; }
    }
    run.accumulator %= fixedStep;
    this.paint();
    if (this.run === run) this.schedule(run);
  }
}
