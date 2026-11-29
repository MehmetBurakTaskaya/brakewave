import { describe, expect, it } from 'vitest';
import {
  CAR_LENGTH,
  DEFAULT_CONFIG,
  DT,
  STYLE_IDS,
  STYLES,
  TAP_AT,
  UNSTABLE_ABOVE,
  createDrivers,
  createSimulation,
  createTraits,
  equilibriumGap,
  equilibriumSpeed,
  idmAcceleration,
  maxCars,
  probeStability,
  styleDriver,
  type LaneSpec,
  type SimConfig,
} from '../src/sim';

const lane = (style: LaneSpec['style'], smoothShare = 0): LaneSpec => ({ style, smoothShare });
const calm: SimConfig = { ...DEFAULT_CONFIG, tapStrength: 0 };
const tap = { strength: DEFAULT_CONFIG.tapStrength, duration: DEFAULT_CONFIG.tapDuration };

function run(config: SimConfig, spec: LaneSpec, seed: number, seconds = config.duration) {
  const sim = createSimulation(config, spec, seed);
  sim.advanceTo(seconds);
  return sim;
}

describe('the model', () => {
  it('asks for no acceleration at the equilibrium gap', () => {
    const driver = styleDriver(DEFAULT_CONFIG, 'typical');
    for (const speed of [0, 5, 15, 25]) {
      expect(idmAcceleration(speed, equilibriumGap(speed, driver), 0, driver)).toBeCloseTo(0, 9);
    }
  });

  it('brakes when closing in and speeds up on an open road', () => {
    const driver = styleDriver(DEFAULT_CONFIG, 'typical');
    expect(idmAcceleration(20, 15, 5, driver)).toBeLessThan(0);
    expect(idmAcceleration(10, 500, 0, driver)).toBeGreaterThan(0);
  });

  it('finds the speed at which everyone fits on the ring', () => {
    const drivers = createDrivers(DEFAULT_CONFIG, lane('typical'), 5);
    const road = DEFAULT_CONFIG.ringLength - drivers.length * CAR_LENGTH;
    const speed = equilibriumSpeed(drivers, road);
    const used = drivers.reduce((sum, d) => sum + equilibriumGap(speed, d), 0);
    expect(used).toBeCloseTo(road, 6);
  });
});

describe('drivers', () => {
  it('are the same people in every lane', () => {
    const typical = createDrivers(DEFAULT_CONFIG, lane('typical'), 11);
    for (const id of STYLE_IDS) {
      const other = createDrivers(DEFAULT_CONFIG, lane(id), 11);
      other.forEach((driver, i) => {
        expect(driver.v0).toBe(typical[i].v0);
        expect(driver.T / typical[i].T).toBeCloseTo(STYLES[id].headway, 9);
        expect(driver.tau / typical[i].tau).toBeCloseTo(STYLES[id].reaction, 9);
        expect(driver.a / typical[i].a).toBeCloseTo(STYLES[id].accel, 9);
        expect(driver.b / typical[i].b).toBeCloseTo(STYLES[id].braking, 9);
      });
    }
  });

  it('do not change when cars are added behind them', () => {
    const few = createTraits(20, 3);
    const many = createTraits(40, 3);
    few.forEach((driver, i) => expect(driver.z).toEqual(many[i].z));
  });

  it('are identical when variability is zero', () => {
    const drivers = createDrivers({ ...DEFAULT_CONFIG, variability: 0 }, lane('smooth'), 9);
    for (const d of drivers) expect(d).toEqual(drivers[0]);
  });

  it('convert to smoothing cars in a fixed order as the share grows', () => {
    const count = (share: number) =>
      createDrivers(DEFAULT_CONFIG, lane('typical', share), 4).map((d) => d.smoothing);
    const tenth = count(0.1);
    const quarter = count(0.25);
    expect(tenth.filter(Boolean)).toHaveLength(Math.round(0.1 * DEFAULT_CONFIG.cars));
    expect(quarter.filter(Boolean)).toHaveLength(Math.round(0.25 * DEFAULT_CONFIG.cars));
    tenth.forEach((smoothing, i) => smoothing && expect(quarter[i]).toBe(true));
  });
});

describe('determinism', () => {
  it('replays exactly from the same seed', () => {
    for (const id of STYLE_IDS) {
      const a = run(DEFAULT_CONFIG, lane(id), 42, 90);
      const b = run(DEFAULT_CONFIG, lane(id), 42, 90);
      expect(Array.from(a.position)).toEqual(Array.from(b.position));
      expect(Array.from(a.speed)).toEqual(Array.from(b.speed));
      expect(a.wave.speed()).toBe(b.wave.speed());
    }
  });

  it('gives a different run for a different seed', () => {
    const a = run(DEFAULT_CONFIG, lane('typical'), 1, 90);
    const b = run(DEFAULT_CONFIG, lane('typical'), 2, 90);
    expect(Array.from(a.position)).not.toEqual(Array.from(b.position));
  });

  it('does not depend on how the steps are batched', () => {
    const a = run(DEFAULT_CONFIG, lane('tailgaters'), 7, 60);
    const b = createSimulation(DEFAULT_CONFIG, lane('tailgaters'), 7);
    for (let t = 0.35; t < 60; t += 0.35) b.advanceTo(t);
    b.advanceTo(60);
    expect(b.steps).toBe(a.steps);
    expect(Array.from(b.position)).toEqual(Array.from(a.position));
  });
});

describe('no car ever overlaps another', () => {
  it('holds for every style at default settings, without the last-resort clamp', () => {
    for (const id of STYLE_IDS) {
      for (const seed of [1, 2, 3]) {
        const sim = run(DEFAULT_CONFIG, lane(id), seed);
        expect(sim.minGap).toBeGreaterThan(0.3);
        expect(sim.contacts).toBe(0);
      }
    }
  });

  it('keeps the order of cars on the ring', () => {
    const sim = createSimulation(DEFAULT_CONFIG, lane('tailgaters'), 8);
    while (!sim.done) {
      sim.step();
      for (let i = 0; i < sim.count; i++) {
        const ahead = i + 1 === sim.count ? sim.position[0] + sim.ringLength : sim.position[i + 1];
        expect(ahead - sim.position[i]).toBeGreaterThan(CAR_LENGTH);
      }
    }
  });

  it('survives extreme settings with finite, non-negative speeds and gaps', () => {
    const extremes: Partial<SimConfig>[] = [
      { reaction: 2, headway: 0.5, variability: 0.4 },
      { cars: maxCars(300), ringLength: 300, reaction: 2 },
      { accel: 4, braking: 0.5, headway: 0.5, reaction: 1.5, tapStrength: 8, tapDuration: 6 },
      { desiredSpeed: 160, cars: 4, ringLength: 2000, variability: 0.4 },
      { accel: 0.3, braking: 4, reaction: 0, cars: 60 },
    ];
    for (const patch of extremes) {
      for (const id of STYLE_IDS) {
        const sim = run({ ...DEFAULT_CONFIG, ...patch, duration: 240 }, lane(id, 0.2), 6);
        expect(sim.minGap).toBeGreaterThan(0);
        for (let i = 0; i < sim.count; i++) {
          expect(Number.isFinite(sim.position[i])).toBe(true);
          expect(sim.speed[i]).toBeGreaterThanOrEqual(0);
          expect(sim.speed[i]).toBeLessThan(80);
        }
      }
    }
  });

  it('caps the number of cars at what the ring can hold', () => {
    const sim = createSimulation(
      { ...DEFAULT_CONFIG, cars: 500, ringLength: 400 },
      lane('typical'),
      1,
    );
    expect(sim.count).toBe(maxCars(400));
  });
});

describe('undisturbed flow', () => {
  it('stays uniform when nobody taps the brakes', () => {
    for (const id of STYLE_IDS) {
      const sim = run(calm, lane(id, id === 'typical' ? 0.2 : 0), 3);
      expect(sim.speedSpread()).toBeLessThan(1e-6);
      expect(sim.meanSpeed()).toBeCloseTo(sim.cruiseSpeed, 6);
      expect(sim.meanStopped()).toBe(0);
      expect(sim.emergencyStops).toBe(0);
    }
  });

  it('is disturbed by a tap, starting with the car that was tapped', () => {
    const sim = createSimulation(DEFAULT_CONFIG, lane('typical'), 3);
    sim.advanceTo(TAP_AT);
    expect(sim.speedSpread()).toBeLessThan(1e-6);
    sim.advanceTo(TAP_AT + DEFAULT_CONFIG.tapDuration);
    const tapped = sim.speed[DEFAULT_CONFIG.tapCar];
    expect(sim.cruiseSpeed - tapped).toBeCloseTo(
      DEFAULT_CONFIG.tapStrength * DEFAULT_CONFIG.tapDuration,
      1,
    );
    expect(Math.min(...sim.speed)).toBe(tapped);
  });

  it('responds to a tap made by hand', () => {
    const sim = createSimulation(calm, lane('smooth'), 3);
    sim.advanceTo(5);
    sim.tap(4, 2, 1);
    sim.advanceTo(6);
    expect(sim.cruiseSpeed - sim.speed[4]).toBeCloseTo(2, 1);
  });
});

describe('stability', () => {
  const typical = styleDriver(DEFAULT_CONFIG, 'typical');

  it('lets a tap die out on a sparse road', () => {
    for (const density of [8, 12, 16]) {
      expect(probeStability(typical, density, tap).amplitude).toBeLessThan(0.02);
    }
  });

  it('lets the same tap grow into stop-and-go on a busy road', () => {
    for (const density of [40, 50, 60]) {
      const result = probeStability(typical, density, tap);
      expect(result.amplitude).toBeGreaterThan(0.5);
      expect(result.meanSpeed).toBeLessThan(result.cruiseSpeed * 0.95);
    }
  });

  it('has a single switch from stable to unstable as the road fills up', () => {
    const unstable = [10, 14, 18, 22, 26, 30, 34, 38, 42].map(
      (density) => probeStability(typical, density, tap).amplitude > 0.1,
    );
    const first = unstable.indexOf(true);
    expect(first).toBeGreaterThan(0);
    expect(unstable.slice(first).every(Boolean)).toBe(true);
  });

  it('is calmed by a longer headway and quicker reactions', () => {
    const careful = { ...typical, T: 2.2, tau: 0.3 };
    expect(probeStability(typical, 45, tap).amplitude).toBeGreaterThan(UNSTABLE_ABOVE);
    expect(probeStability(careful, 45, tap).amplitude).toBeLessThan(UNSTABLE_ABOVE);
  });

  it('shows three different outcomes in the default lanes', () => {
    const [tailgaters, middle, smooth] = (['tailgaters', 'typical', 'smooth'] as const).map((id) =>
      run(DEFAULT_CONFIG, lane(id), 2008),
    );
    // Stop-and-go, a wave that keeps rolling, and a tap that is forgotten.
    expect(tailgaters.meanStopped()).toBeGreaterThan(60);
    expect(middle.speedSpread()).toBeGreaterThan(0.3 * middle.cruiseSpeed);
    expect(middle.meanStopped()).toBeLessThan(tailgaters.meanStopped() / 3);
    expect(smooth.speedSpread()).toBeLessThan(0.1 * smooth.cruiseSpeed);
    expect(smooth.meanStopped()).toBe(0);
    // The lane that started fastest ends slowest.
    expect(tailgaters.cruiseSpeed).toBeGreaterThan(smooth.cruiseSpeed);
    expect(tailgaters.meanSpeed()).toBeLessThan(smooth.meanSpeed());
  });
});

describe('the wave', () => {
  it('is not reported on a calm road', () => {
    expect(run(calm, lane('tailgaters'), 1).wave.speed()).toBeNull();
    expect(run(DEFAULT_CONFIG, lane('smooth'), 1).wave.speed()).toBeNull();
  });

  it('travels against the traffic at a plausible speed while every car moves forward', () => {
    for (const id of ['tailgaters', 'typical', 'hesitant'] as const) {
      for (const seed of [1, 2, 3]) {
        const sim = run(DEFAULT_CONFIG, lane(id), seed);
        const kmh = sim.wave.speed()! * 3.6;
        expect(kmh).toBeLessThan(-8);
        expect(kmh).toBeGreaterThan(-35);
        for (let i = 0; i < sim.count; i++) expect(sim.distance(i)).toBeGreaterThan(1000);
      }
    }
  });

  it('is measured the same way for identical drivers', () => {
    const result = probeStability(styleDriver(DEFAULT_CONFIG, 'tailgaters'), 45, tap, {
      trackWave: true,
    });
    expect(result.waveSpeed! * 3.6).toBeLessThan(-8);
    expect(result.waveSpeed! * 3.6).toBeGreaterThan(-25);
  });
});

describe('smoothing cars', () => {
  it('dissolve the wave among typical drivers at a 20% share', () => {
    for (const seed of [1, 2, 3, 4]) {
      const without = run(DEFAULT_CONFIG, lane('typical'), seed);
      const withCars = run(DEFAULT_CONFIG, lane('typical', 0.2), seed);
      expect(withCars.speedSpread()).toBeLessThan(0.15 * withCars.cruiseSpeed);
      expect(withCars.meanStopped()).toBeLessThan(without.meanStopped());
      expect(withCars.meanSpeed()).toBeGreaterThan(without.meanSpeed());
    }
  });
});

describe('bookkeeping', () => {
  it('advances in fixed steps and stops at the end of the run', () => {
    const sim = createSimulation({ ...DEFAULT_CONFIG, duration: 30 }, lane('typical'), 1);
    sim.advanceTo(1e9);
    expect(sim.done).toBe(true);
    expect(sim.time).toBeCloseTo(30, 9);
    expect(sim.steps).toBe(Math.round(30 / DT));
  });

  it('derives flow from density and average speed', () => {
    const sim = run(calm, lane('typical'), 1, 60);
    const perKm = (sim.count / sim.ringLength) * 1000;
    expect(sim.flow()).toBeCloseTo(perKm * sim.cruiseSpeed * 3.6, 3);
  });
});
