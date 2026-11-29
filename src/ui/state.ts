import {
  DEFAULT_CONFIG,
  STYLE_IDS,
  maxCars,
  type LaneSpec,
  type SimConfig,
  type StyleId,
} from '../sim';

export interface AppState {
  config: SimConfig;
  lanes: [LaneSpec, LaneSpec, LaneSpec];
  seed: number;
  /** Simulated seconds per real second. */
  speed: number;
}

export const SPEEDS = [1, 2, 4, 8, 16, 32] as const;

/** Slider ranges, shared by the settings panel and the URL parser. */
export const LIMITS = {
  cars: [4, 200],
  ringLength: [300, 1500],
  desiredSpeed: [40, 160],
  headway: [0.6, 3],
  reaction: [0, 1.5],
  accel: [0.5, 3],
  braking: [0.5, 4],
  variability: [0, 0.4],
  tapStrength: [0, 8],
  tapDuration: [0.5, 6],
  duration: [120, 600],
  smoothShare: [0, 0.5],
} as const;

export const DEFAULT_STATE: AppState = {
  config: DEFAULT_CONFIG,
  lanes: [
    { style: 'tailgaters', smoothShare: 0 },
    { style: 'typical', smoothShare: 0 },
    { style: 'smooth', smoothShare: 0 },
  ],
  // The year Sugiyama and colleagues put 22 cars on a circle and filmed a jam forming by itself.
  seed: 2008,
  speed: 8,
};

export function cloneState(state: AppState): AppState {
  return {
    ...state,
    config: { ...state.config },
    lanes: state.lanes.map((lane) => ({ ...lane })) as AppState['lanes'],
  };
}

const SHORT: Record<StyleId, string> = {
  tailgaters: 'tg',
  typical: 'ty',
  smooth: 'sm',
  hesitant: 'he',
  pushy: 'pu',
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Settings depend on each other: a shorter ring holds fewer cars, fewer cars shorten the list of who can tap. */
export function normalise(state: AppState): void {
  const c = state.config;
  c.cars = clamp(Math.round(c.cars), LIMITS.cars[0], maxCars(c.ringLength));
  c.tapCar = clamp(Math.round(c.tapCar), 0, c.cars - 1);
}

function readNumber(
  params: URLSearchParams,
  key: string,
  fallback: number,
  [min, max]: readonly [number, number],
) {
  const raw = params.get(key);
  if (raw === null || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? clamp(value, min, max) : fallback;
}

export function encodeState(state: AppState): string {
  const c = state.config;
  const params = new URLSearchParams({
    lanes: state.lanes.map((lane) => SHORT[lane.style]).join('-'),
    acc: state.lanes.map((lane) => Math.round(lane.smoothShare * 100)).join('-'),
    cars: String(c.cars),
    ring: String(c.ringLength),
    v0: String(c.desiredSpeed),
    gap: String(c.headway),
    react: String(c.reaction),
    accel: String(c.accel),
    brake: String(c.braking),
    spread: String(Math.round(c.variability * 100)),
    car: String(c.tapCar + 1),
    hard: String(c.tapStrength),
    long: String(c.tapDuration),
    run: String(c.duration),
    seed: String(state.seed),
    speed: String(state.speed),
  });
  return params.toString();
}

export function decodeState(query: string): AppState {
  const params = new URLSearchParams(query);
  const d = DEFAULT_STATE;
  const state = cloneState(d);

  (params.get('lanes') ?? '').split('-').forEach((code, i) => {
    const id = STYLE_IDS.find((s) => SHORT[s] === code);
    if (id && i < 3) state.lanes[i].style = id;
  });
  (params.get('acc') ?? '').split('-').forEach((raw, i) => {
    const value = Number(raw);
    if (raw !== '' && Number.isFinite(value) && i < 3) {
      state.lanes[i].smoothShare = clamp(value / 100, ...LIMITS.smoothShare);
    }
  });

  const speed = readNumber(params, 'speed', d.speed, [1, 32]);
  state.speed = SPEEDS.reduce((best, s) =>
    Math.abs(s - speed) < Math.abs(best - speed) ? s : best,
  );
  state.seed = Math.round(readNumber(params, 'seed', d.seed, [0, 999999]));

  const c = d.config;
  state.config = {
    cars: Math.round(readNumber(params, 'cars', c.cars, LIMITS.cars)),
    ringLength: Math.round(readNumber(params, 'ring', c.ringLength, LIMITS.ringLength)),
    desiredSpeed: readNumber(params, 'v0', c.desiredSpeed, LIMITS.desiredSpeed),
    headway: readNumber(params, 'gap', c.headway, LIMITS.headway),
    reaction: readNumber(params, 'react', c.reaction, LIMITS.reaction),
    accel: readNumber(params, 'accel', c.accel, LIMITS.accel),
    braking: readNumber(params, 'brake', c.braking, LIMITS.braking),
    variability: readNumber(params, 'spread', c.variability * 100, [0, 40]) / 100,
    tapCar: Math.round(readNumber(params, 'car', c.tapCar + 1, [1, 200])) - 1,
    tapStrength: readNumber(params, 'hard', c.tapStrength, LIMITS.tapStrength),
    tapDuration: readNumber(params, 'long', c.tapDuration, LIMITS.tapDuration),
    duration: Math.round(readNumber(params, 'run', c.duration, LIMITS.duration)),
  };
  normalise(state);
  return state;
}
