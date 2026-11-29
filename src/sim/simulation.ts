import { createDrivers } from './drivers';
import { equilibriumGap, equilibriumSpeed, idmAcceleration } from './model';
import { PACE_ALLOWANCE, PACE_WINDOW } from './styles';
import {
  CAR_LENGTH,
  DT,
  MAX_BRAKING,
  MAX_DELAY,
  STOPPED_BELOW,
  TAP_AT,
  maxCars,
  type DriverParams,
  type LaneSpec,
  type SimConfig,
} from './types';
import { WaveTracker } from './wave';

/** Closest two bumpers are ever allowed to get; reaching it counts as a failure of the model. */
const CONTACT_GAP = 0.1;
/** Distance the emergency rule aims to keep clear. */
const SAFETY_MARGIN = 0.5;
const HISTORY = Math.ceil(MAX_DELAY / DT) + 2;
/** m/s². */
const NEGLIGIBLE = 1e-9;
const TAP_STEP = Math.round(TAP_AT / DT);

export interface Tap {
  car: number;
  /** Deceleration, m/s². */
  strength: number;
  /** Seconds. */
  duration: number;
}

export interface RingSetup {
  drivers: DriverParams[];
  /** Circumference in metres. */
  ringLength: number;
  /** Length of the run in seconds. */
  duration: number;
  /** The scripted brake tap at TAP_AT, or null for a run that is left alone. */
  tap: Tap | null;
  /** Wave measurement can be switched off for batch runs that do not read it. */
  trackWave?: boolean;
}

/**
 * One ring road. Car i follows car i + 1 and the last car follows car 0. Positions are
 * kept unwrapped (they only ever grow), which keeps gaps and odometers trivial; the
 * renderer takes them modulo the ring length.
 */
export class Simulation {
  readonly drivers: DriverParams[];
  readonly count: number;
  readonly ringLength: number;
  readonly duration: number;
  /** Speed of the undisturbed flow this lane starts in, m/s. */
  readonly cruiseSpeed: number;

  readonly position: Float64Array;
  readonly speed: Float64Array;
  readonly accel: Float64Array;
  readonly gap: Float64Array;
  /** Seconds each car has spent standing still. */
  readonly stopped: Float64Array;
  /** Simulated time until which a car is being braked by a tap. */
  readonly tapUntil: Float64Array;

  readonly wave: WaveTracker;

  steps = 0;
  /** Times a driver had to fall back on undelayed emergency braking. */
  emergencyStops = 0;
  /** Car-steps in which two cars had to be held apart. Zero in any sane setup. */
  contacts = 0;
  /** Smallest gap seen so far, metres. */
  minGap = Infinity;

  private readonly start: Float64Array;
  /** Smoothed speed of the car ahead, used by smoothing cars only. */
  private readonly pace: Float64Array;
  private readonly braking: Uint8Array;
  private readonly tapStrength: Float64Array;
  private readonly delaySteps: Float64Array;
  private readonly speedHistory: Float64Array;
  private readonly gapHistory: Float64Array;
  private readonly scripted: Tap | null;

  constructor(setup: RingSetup) {
    const n = setup.drivers.length;
    this.count = n;
    this.ringLength = setup.ringLength;
    this.duration = setup.duration;
    this.drivers = setup.drivers;
    this.scripted = setup.tap;

    this.position = new Float64Array(n);
    this.speed = new Float64Array(n);
    this.accel = new Float64Array(n);
    this.gap = new Float64Array(n);
    this.stopped = new Float64Array(n);
    this.tapUntil = new Float64Array(n).fill(-1);
    this.tapStrength = new Float64Array(n);
    this.start = new Float64Array(n);
    this.braking = new Uint8Array(n);
    this.delaySteps = Float64Array.from(this.drivers, (d) => d.tau / DT);
    this.speedHistory = new Float64Array(HISTORY * n);
    this.gapHistory = new Float64Array(HISTORY * n);

    // Start in the exact steady state of this particular set of drivers, so anything that
    // happens afterwards is caused by the tap and not by the starting grid.
    const road = this.ringLength - n * CAR_LENGTH;
    this.cruiseSpeed = equilibriumSpeed(this.drivers, road);
    const gaps = this.drivers.map((d) => equilibriumGap(this.cruiseSpeed, d));
    const scale = road / gaps.reduce((sum, g) => sum + g, 0);
    let x = 0;
    for (let i = 0; i < n; i++) {
      this.position[i] = this.start[i] = x;
      this.speed[i] = this.cruiseSpeed;
      this.gap[i] = gaps[i] * scale;
      x += CAR_LENGTH + this.gap[i];
    }
    for (let k = 0; k < HISTORY; k++) {
      this.speedHistory.set(this.speed, k * n);
      this.gapHistory.set(this.gap, k * n);
    }
    this.pace = new Float64Array(n).fill(this.cruiseSpeed);
    this.wave = new WaveTracker(this.ringLength, this.cruiseSpeed, setup.trackWave ?? true);
  }

  get time(): number {
    return this.steps * DT;
  }

  get done(): boolean {
    return this.time >= this.duration - 1e-9;
  }

  /** Makes one car brake at `strength` m/s² for `duration` seconds from now. */
  tap(car: number, strength: number, duration: number): void {
    const i = ((Math.round(car) % this.count) + this.count) % this.count;
    this.tapUntil[i] = this.time + duration;
    this.tapStrength[i] = strength;
  }

  step(): void {
    const n = this.count;
    const { position, speed, accel, gap, drivers } = this;
    const time = this.time;

    if (this.scripted && this.steps === TAP_STEP) {
      this.tap(this.scripted.car, this.scripted.strength, this.scripted.duration);
    }

    const slot = this.steps % HISTORY;
    for (let i = 0; i < n; i++) {
      const ahead = i + 1 === n ? position[0] + this.ringLength : position[i + 1];
      gap[i] = ahead - position[i] - CAR_LENGTH;
      if (gap[i] < this.minGap) this.minGap = gap[i];
    }
    this.speedHistory.set(speed, slot * n);
    this.gapHistory.set(gap, slot * n);

    for (let i = 0; i < n; i++) {
      const lead = i + 1 === n ? 0 : i + 1;
      const p = drivers[i];

      // The driver responds to what the road looked like one reaction time ago. Delays
      // that fall between two stored steps are interpolated.
      const back = this.delaySteps[i];
      const whole = Math.floor(back);
      const part = back - whole;
      const near = ((slot - whole + HISTORY) % HISTORY) * n;
      const far = ((slot - whole - 1 + 2 * HISTORY) % HISTORY) * n;
      const seenSpeed =
        this.speedHistory[near + i] +
        part * (this.speedHistory[far + i] - this.speedHistory[near + i]);
      const seenLead =
        this.speedHistory[near + lead] +
        part * (this.speedHistory[far + lead] - this.speedHistory[near + lead]);
      const seenGap =
        this.gapHistory[near + i] + part * (this.gapHistory[far + i] - this.gapHistory[near + i]);

      // What the driver does know is how the gap was changing, so the stale gap is carried
      // forward at the closing speed seen back then. Own speed is read off the dashboard.
      let a = idmAcceleration(seenSpeed, seenGap, seenSpeed - seenLead, p);

      if (p.smoothing) {
        // Jam absorption: a smoothing car will not sprint into the back of the next queue.
        // It tracks the average speed of the car ahead and stays close to that pace, so the
        // gap that opens in front of it soaks up the stop that would have come next.
        this.pace[i] += (DT / PACE_WINDOW) * (speed[lead] - this.pace[i]);
        a = Math.min(a, this.pace[i] + PACE_ALLOWANCE - speed[i]);
      }
      if (time < this.tapUntil[i]) a = Math.min(a, -this.tapStrength[i]);

      // Emergency braking is the one thing that is not delayed. The driver may never be
      // faster than the speed from which a full stop still ends behind the car ahead, even
      // if that car stands on its brakes this instant (the safety condition of Gipps and
      // Krauss). One step of travel is taken off the gap because the limit binds a step late.
      const room = gap[i] - SAFETY_MARGIN - speed[i] * DT;
      const safe = Math.sqrt(speed[lead] * speed[lead] + 2 * MAX_BRAKING * Math.max(room, 0));
      if (speed[i] + a * DT > safe) {
        a = (safe - speed[i]) / DT;
        if (!this.braking[i]) this.emergencyStops++;
        this.braking[i] = 1;
      } else {
        this.braking[i] = 0;
      }

      // The starting grid is an equilibrium only to rounding error. An unstable lane would
      // amplify that error into a jam with no visible cause within minutes, so anything
      // this far below what a car can do is treated as exactly zero.
      if (Math.abs(a) < NEGLIGIBLE) a = 0;
      accel[i] = Math.min(p.a, Math.max(-MAX_BRAKING, a));
    }

    for (let i = 0; i < n; i++) {
      const before = speed[i];
      const after = Math.max(0, before + accel[i] * DT);
      position[i] += 0.5 * (before + after) * DT;
      speed[i] = after;
      if (after < STOPPED_BELOW) this.stopped[i] += DT;
    }

    // Last resort so that extreme settings degrade into a bump-to-bump queue instead of
    // cars passing through each other. Every use is counted and shown.
    for (let i = n - 1; i >= 0; i--) {
      const lead = i + 1 === n ? 0 : i + 1;
      const ahead = lead === 0 ? position[0] + this.ringLength : position[lead];
      const limit = ahead - CAR_LENGTH - CONTACT_GAP;
      if (position[i] > limit) {
        position[i] = limit;
        speed[i] = Math.min(speed[i], speed[lead]);
        this.contacts++;
      }
    }

    this.steps++;
    this.wave.observe(this.time, position, speed);
  }

  /** Runs until `time` seconds of simulated time, or to the end of the run. */
  advanceTo(time: number): void {
    const target = Math.min(time, this.duration);
    while (this.time < target - 1e-9) this.step();
  }

  /** Metres car `i` has driven since the start. */
  distance(i: number): number {
    return this.position[i] - this.start[i];
  }

  /** Average speed of all cars since the start, m/s. */
  meanSpeed(): number {
    if (this.steps === 0) return this.cruiseSpeed;
    let total = 0;
    for (let i = 0; i < this.count; i++) total += this.distance(i);
    return total / this.count / this.time;
  }

  /** Average speed of all cars right now, m/s. */
  currentSpeed(): number {
    let total = 0;
    for (let i = 0; i < this.count; i++) total += this.speed[i];
    return total / this.count;
  }

  /** Difference between the fastest and the slowest car right now, m/s. */
  speedSpread(): number {
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < this.count; i++) {
      low = Math.min(low, this.speed[i]);
      high = Math.max(high, this.speed[i]);
    }
    return high - low;
  }

  meanStopped(): number {
    let total = 0;
    for (let i = 0; i < this.count; i++) total += this.stopped[i];
    return total / this.count;
  }

  /** Cars per hour past a fixed point, from the average speed since the start. */
  flow(): number {
    return (this.count / this.ringLength) * this.meanSpeed() * 3600;
  }
}

/** Builds the ring for one lane of the app: drivers from the seed, style from the lane. */
export function createSimulation(config: SimConfig, lane: LaneSpec, seed: number): Simulation {
  const cars = Math.max(2, Math.min(Math.round(config.cars), maxCars(config.ringLength)));
  const drivers = createDrivers({ ...config, cars }, lane, seed);
  const tap =
    config.tapStrength > 0 && config.tapDuration > 0
      ? { car: config.tapCar, strength: config.tapStrength, duration: config.tapDuration }
      : null;
  return new Simulation({
    drivers,
    ringLength: config.ringLength,
    duration: config.duration,
    tap,
  });
}
