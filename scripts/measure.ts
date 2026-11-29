/**
 * Prints the figures quoted in the README.
 * Usage: npm run measure -- [seeds]
 */
import {
  DEFAULT_CONFIG,
  STYLES,
  STYLE_IDS,
  createSimulation,
  density,
  probeStability,
  styleDriver,
  type LaneSpec,
  type SimConfig,
  type StyleId,
} from '../src/sim';

const seeds = Number(process.argv[2] ?? 100);
const tap = { strength: DEFAULT_CONFIG.tapStrength, duration: DEFAULT_CONFIG.tapDuration };
const perKm = density(DEFAULT_CONFIG);

interface Outcome {
  cruise: number;
  mean: number;
  stopped: number;
  emergencies: number;
  wave: number | null;
  calm: boolean;
}

function run(config: SimConfig, lane: LaneSpec, seed: number): Outcome {
  const sim = createSimulation(config, lane, seed);
  sim.advanceTo(config.duration);
  return {
    cruise: sim.cruiseSpeed * 3.6,
    mean: sim.meanSpeed() * 3.6,
    stopped: sim.meanStopped(),
    emergencies: sim.emergencyStops,
    wave: sim.wave.speed() === null ? null : sim.wave.speed()! * 3.6,
    calm: sim.speedSpread() < 0.1 * sim.cruiseSpeed,
  };
}

function sample(config: SimConfig, lane: LaneSpec): Outcome[] {
  return Array.from({ length: seeds }, (_, i) => run(config, lane, i + 1));
}

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

const median = (values: number[]) => quantile(values, 0.5);
const f = (value: number, digits = 1) => value.toFixed(digits);

function describe(label: string, outcomes: Outcome[]): void {
  const waves = outcomes.map((o) => o.wave).filter((w): w is number => w !== null);
  console.log(
    `  ${label.padEnd(26)} sets off ${f(median(outcomes.map((o) => o.cruise)))}` +
      `  averages ${f(median(outcomes.map((o) => o.mean)))} km/h` +
      ` (5-95%: ${f(
        quantile(
          outcomes.map((o) => o.mean),
          0.05,
        ),
      )}-${f(
        quantile(
          outcomes.map((o) => o.mean),
          0.95,
        ),
      )})` +
      `  stopped ${f(median(outcomes.map((o) => o.stopped)), 0)} s/car` +
      `  emergency ${f(median(outcomes.map((o) => o.emergencies)), 0)}` +
      `  wave ${waves.length ? `${f(median(waves))} (${f(Math.min(...waves))}..${f(Math.max(...waves))}) km/h in ${waves.length} runs` : 'none'}` +
      `  calm at the end in ${outcomes.filter((o) => o.calm).length}/${seeds}`,
  );
}

console.log(`${seeds} seeds (1..${seeds}). Defaults: ${JSON.stringify(DEFAULT_CONFIG)}`);
console.log(`Density ${f(perKm)} cars/km.`);

console.log('\nEvery style at default settings');
const byStyle = new Map<StyleId, Outcome[]>();
for (const id of STYLE_IDS) {
  const outcomes = sample(DEFAULT_CONFIG, { style: id, smoothShare: 0 });
  byStyle.set(id, outcomes);
  describe(STYLES[id].name, outcomes);
}

const tail = byStyle.get('tailgaters')!;
const typical = byStyle.get('typical')!;
const smooth = byStyle.get('smooth')!;
let smoothFirst = 0;
let tailLast = 0;
for (let i = 0; i < seeds; i++) {
  if (smooth[i].mean > typical[i].mean && smooth[i].mean > tail[i].mean) smoothFirst++;
  if (tail[i].mean < typical[i].mean && tail[i].mean < smooth[i].mean) tailLast++;
}
console.log(`  Paired by seed: smooth fastest of the default three in ${smoothFirst}/${seeds},`);
console.log(`  tailgaters slowest in ${tailLast}/${seeds}.`);

console.log('\nThe same lanes when nobody taps the brakes');
for (const id of ['tailgaters', 'typical', 'smooth'] as const) {
  describe(
    STYLES[id].name,
    sample({ ...DEFAULT_CONFIG, tapStrength: 0 }, { style: id, smoothShare: 0 }),
  );
}

console.log('\nSmoothing cars, by share');
for (const id of ['typical', 'tailgaters'] as const) {
  for (const share of [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5]) {
    describe(
      `${STYLES[id].name} + ${Math.round(share * 100)}%`,
      sample(DEFAULT_CONFIG, { style: id, smoothShare: share }),
    );
  }
}

console.log(
  `\nHeadway at fixed reflexes: identical drivers, typical reflexes, ${f(perKm)} cars/km, 10 minutes`,
);
for (const tau of [0.5, DEFAULT_CONFIG.reaction, 0.9]) {
  console.log(`  reaction ${tau} s`);
  for (const T of [0.6, 0.8, 1.0, 1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.4]) {
    const r = probeStability({ ...styleDriver(DEFAULT_CONFIG, 'typical'), T, tau }, perKm, tap, {
      seconds: 600,
    });
    console.log(
      `    headway ${f(T)} s  sets off ${f(r.cruiseSpeed * 3.6)}  averages ${f(r.meanSpeed * 3.6)} km/h` +
        `  stopped ${f(r.stopped, 0)} s/car  ${r.amplitude > 0.1 ? 'unstable' : 'calm'}`,
    );
  }
}

console.log('\nDensity at which the tap first survives (identical drivers, 1 car/km steps)');
for (const id of STYLE_IDS) {
  const driver = styleDriver(DEFAULT_CONFIG, id);
  let first: number | null = null;
  for (let d = 6; d <= 120 && first === null; d++) {
    if (probeStability(driver, d, tap).amplitude > 0.1) first = d;
  }
  console.log(`  ${STYLES[id].name.padEnd(18)} ${first ?? 'never'} cars/km`);
}
