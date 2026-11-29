import { STYLES } from './styles';
import { Simulation } from './simulation';
import {
  CAR_LENGTH,
  MIN_GAP,
  TAP_AT,
  type DriverParams,
  type SimConfig,
  type StyleId,
} from './types';

/** Cars on the ring of a stability probe. The ring length is set to give the wanted density. */
export const PROBE_CARS = 24;
/** Seconds a probe runs after the tap. */
export const PROBE_SECONDS = 240;
/** Densest road that can exist at all, cars per km. */
export const JAM_DENSITY = 1000 / (CAR_LENGTH + MIN_GAP);
/** A lane whose speeds still differ by more than this share of cruising speed is unstable. */
export const UNSTABLE_ABOVE = 0.1;

export interface ProbeResult {
  /**
   * Spread between the fastest and slowest car, averaged over the last 30 s and divided by
   * the cruising speed. Near 0: the tap died out. Near or above 1: stop-and-go.
   */
  amplitude: number;
  /** Cruising speed before the tap, m/s. */
  cruiseSpeed: number;
  /** Average speed of all cars over the whole probe, m/s. */
  meanSpeed: number;
  /** Seconds the average car stood still. */
  stopped: number;
  waveSpeed: number | null;
}

/** The typical driver of a style, with no spread between drivers. */
export function styleDriver(config: SimConfig, style: StyleId): DriverParams {
  const s = STYLES[style];
  return {
    v0: config.desiredSpeed / 3.6,
    T: config.headway * s.headway,
    tau: config.reaction * s.reaction,
    a: config.accel * s.accel,
    b: config.braking * s.braking,
    smoothing: false,
  };
}

/**
 * Puts identical drivers on a ring at `carsPerKm`, lets one of them tap the brakes and
 * reports what is left of the disturbance four minutes later.
 */
export function probeStability(
  driver: DriverParams,
  carsPerKm: number,
  tap: { strength: number; duration: number },
  options: { seconds?: number; trackWave?: boolean } = {},
): ProbeResult {
  const seconds = options.seconds ?? PROBE_SECONDS;
  const sim = new Simulation({
    drivers: Array.from({ length: PROBE_CARS }, () => driver),
    ringLength: (PROBE_CARS / Math.min(carsPerKm, JAM_DENSITY * 0.98)) * 1000,
    duration: TAP_AT + seconds,
    tap: { car: 0, ...tap },
    trackWave: options.trackWave ?? false,
  });

  sim.advanceTo(TAP_AT + seconds - 30);
  let spread = 0;
  let samples = 0;
  while (!sim.done) {
    sim.step();
    spread += sim.speedSpread();
    samples++;
  }
  return {
    amplitude: spread / samples / sim.cruiseSpeed,
    cruiseSpeed: sim.cruiseSpeed,
    meanSpeed: sim.meanSpeed(),
    stopped: sim.meanStopped(),
    waveSpeed: sim.wave.speed(),
  };
}
