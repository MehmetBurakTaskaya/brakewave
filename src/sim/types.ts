/** Fixed timestep in seconds. Every delay and duration is resolved against this grid. */
export const DT = 0.05;
export const CAR_LENGTH = 5;
/** Bumper-to-bumper distance kept at a standstill, the s0 of the model. */
export const MIN_GAP = 2;
/** Exponent of the free-road term. 4 is the usual choice for the Intelligent Driver Model. */
export const FREE_EXPONENT = 4;
/** The scripted brake tap happens this long after the start, so the calm flow is seen first. */
export const TAP_AT = 10;
/** Below this speed a car counts as standing still. */
export const STOPPED_BELOW = 0.3;
/** Reaction delays are capped here; it also sizes the history buffer. */
export const MAX_DELAY = 3;
/** Hardest deceleration a car can produce, roughly a full emergency stop on a dry road. */
export const MAX_BRAKING = 8;
export const STYLE_IDS = ['tailgaters', 'typical', 'smooth', 'hesitant', 'pushy'] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export interface SimConfig {
  cars: number;
  /** Circumference of the ring in metres. */
  ringLength: number;
  /** Desired speed on an empty road, km/h. */
  desiredSpeed: number;
  /** Time headway of a typical driver, seconds. */
  headway: number;
  /** Reaction delay of a typical driver, seconds. */
  reaction: number;
  /** Maximum acceleration, m/s². */
  accel: number;
  /** Comfortable braking, m/s². */
  braking: number;
  /** Relative spread of the five parameters above across drivers, 0 to 0.4. */
  variability: number;
  /** Index of the car that taps the brakes, counted along the road from the start line. */
  tapCar: number;
  /** Deceleration of the tap, m/s². */
  tapStrength: number;
  /** Length of the tap, seconds. */
  tapDuration: number;
  /** Length of one run, seconds. */
  duration: number;
}

export interface LaneSpec {
  style: StyleId;
  /** Share of cars in this lane that are smoothing (adaptive-cruise) cars, 0 to 1. */
  smoothShare: number;
}

export interface DriverParams {
  /** Desired speed, m/s. */
  v0: number;
  /** Time headway, s. */
  T: number;
  /** Reaction delay, s. */
  tau: number;
  /** Maximum acceleration, m/s². */
  a: number;
  /** Comfortable braking, m/s². */
  b: number;
  /** True for a smoothing car. */
  smoothing: boolean;
}

export const DEFAULT_CONFIG: SimConfig = {
  cars: 36,
  ringLength: 800,
  desiredSpeed: 100,
  headway: 1.2,
  reaction: 0.7,
  accel: 1.5,
  braking: 1.8,
  variability: 0.1,
  tapCar: 25,
  tapStrength: 3,
  tapDuration: 2,
  duration: 300,
};

/** Most cars that fit on the ring with a little room to move. */
export function maxCars(ringLength: number): number {
  return Math.max(2, Math.floor(ringLength / (CAR_LENGTH + MIN_GAP + 1)));
}

/** Cars per kilometre. */
export function density(config: SimConfig): number {
  return (config.cars / config.ringLength) * 1000;
}
