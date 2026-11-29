import { createRng, deriveSeed, standardNormal } from './rng';
import { SMOOTHING_CAR, STYLES } from './styles';
import { MAX_DELAY, type DriverParams, type LaneSpec, type SimConfig } from './types';

/** What the seed decides about one driver, before any lane or slider is applied. */
export interface DriverTraits {
  /** Standard-normal deviates for desired speed, headway, reaction, acceleration, braking. */
  z: [number, number, number, number, number];
  /** Position in the queue for becoming a smoothing car; lowest ranks convert first. */
  smoothRank: number;
}

/**
 * The same seed gives the same people whatever the settings: every driver draws from a
 * stream of their own, so adding a car or moving a slider never reshuffles the others.
 */
export function createTraits(count: number, seed: number): DriverTraits[] {
  const lottery: number[] = [];
  const traits: DriverTraits[] = [];
  for (let i = 0; i < count; i++) {
    const rng = createRng(deriveSeed(seed, i));
    const z: DriverTraits['z'] = [
      standardNormal(rng),
      standardNormal(rng),
      standardNormal(rng),
      standardNormal(rng),
      standardNormal(rng),
    ];
    lottery.push(rng());
    traits.push({ z, smoothRank: 0 });
  }
  const order = lottery.map((u, i) => [u, i] as const).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  order.forEach(([, i], rank) => (traits[i].smoothRank = rank));
  return traits;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Deviates are cut at two sigma so one extreme draw cannot dominate a 30-car ring. */
const spread = (z: number, variability: number) => Math.exp(variability * clamp(z, -2, 2));

export function createDrivers(config: SimConfig, lane: LaneSpec, seed: number): DriverParams[] {
  const style = STYLES[lane.style];
  const traits = createTraits(config.cars, seed);
  const smoothing = Math.round(clamp(lane.smoothShare, 0, 1) * config.cars);
  const v0 = config.desiredSpeed / 3.6;

  return traits.map(({ z, smoothRank }) => {
    if (smoothRank < smoothing) return { ...SMOOTHING_CAR, v0, smoothing: true };
    const k = config.variability;
    return {
      // Desired speed varies half as much as the rest: people disagree less about the limit.
      v0: clamp(v0 * spread(z[0], k * 0.5), 3, 70),
      T: clamp(config.headway * style.headway * spread(z[1], k), 0.3, 5),
      tau: clamp(config.reaction * style.reaction * spread(z[2], k), 0, MAX_DELAY),
      a: clamp(config.accel * style.accel * spread(z[3], k), 0.2, 5),
      b: clamp(config.braking * style.braking * spread(z[4], k), 0.3, 6),
      smoothing: false,
    };
  });
}
