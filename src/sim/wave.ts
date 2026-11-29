import { CAR_LENGTH } from './types';

/** Seconds between two snapshots of the road that are compared with each other. */
const LAG = 6;
/** Seconds between snapshots. */
const EVERY = 1;
/** Fastest pattern speed that is searched for, m/s, in either direction. */
const FASTEST = 20;
/** Number of recent estimates the reported speed is the median of. */
const KEEP = 30;

/**
 * Measures how fast a slow-down travels along the road.
 *
 * Once a second the speeds of all cars are laid out as a profile along the ring. The
 * profile is then compared with the one from a few seconds earlier: the shift that makes
 * the two line up best, divided by the time between them, is the speed of the pattern.
 * This follows whatever waves exist, however many there are, without having to decide
 * where one jam ends and the next begins.
 */
export class WaveTracker {
  private readonly ringLength: number;
  private readonly cells: number;
  private readonly cellLength: number;
  private readonly floor: number;
  private readonly profiles: Float64Array[] = [];
  private readonly estimates: number[] = [];
  private nextSample: number;

  constructor(ringLength: number, cruiseSpeed: number, enabled = true) {
    this.nextSample = enabled ? EVERY : Infinity;
    this.ringLength = ringLength;
    this.cells = Math.max(32, Math.min(512, Math.round(ringLength / 3)));
    this.cellLength = ringLength / this.cells;
    // Speed differences smaller than this are treated as a flat road with no wave on it.
    this.floor = Math.max(0.4, 0.05 * cruiseSpeed);
  }

  observe(time: number, position: Float64Array, speed: Float64Array): void {
    if (time < this.nextSample - 1e-9) return;
    this.nextSample += EVERY;

    const profile = this.profile(position, speed);
    this.profiles.push(profile);
    const span = Math.round(LAG / EVERY);
    if (this.profiles.length <= span) return;
    const earlier = this.profiles.shift()!;

    const shift = this.bestShift(earlier, profile);
    if (shift !== null) {
      this.estimates.push((shift * this.cellLength) / LAG);
      if (this.estimates.length > KEEP) this.estimates.shift();
    } else if (this.estimates.length > 0) {
      // A road that has gone flat forgets its old waves one sample at a time.
      this.estimates.shift();
    }
  }

  /** Speed along the ring, with the mean taken out, interpolated between neighbouring cars. */
  private profile(position: Float64Array, speed: Float64Array): Float64Array {
    const { cells, cellLength, ringLength } = this;
    const out = new Float64Array(cells);
    const n = position.length;
    for (let i = 0; i < n; i++) {
      const lead = i + 1 === n ? 0 : i + 1;
      const from = position[i];
      const to = lead === 0 ? position[0] + ringLength : position[lead];
      const first = Math.ceil(from / cellLength);
      const last = Math.ceil(to / cellLength);
      for (let c = first; c < last; c++) {
        const t = (c * cellLength - from) / Math.max(to - from, CAR_LENGTH);
        out[((c % cells) + cells) % cells] = speed[i] + t * (speed[lead] - speed[i]);
      }
    }
    let mean = 0;
    for (let c = 0; c < cells; c++) mean += out[c];
    mean /= cells;
    for (let c = 0; c < cells; c++) out[c] -= mean;
    return out;
  }

  /** Shift in cells (fractional) that best maps `a` onto `b`, or null if the road is flat. */
  private bestShift(a: Float64Array, b: Float64Array): number | null {
    const { cells } = this;
    let power = 0;
    for (let c = 0; c < cells; c++) power += b[c] * b[c];
    if (Math.sqrt(power / cells) < this.floor) return null;

    const reach = Math.min(Math.floor(cells / 2) - 1, Math.ceil((FASTEST * LAG) / this.cellLength));
    const score = (shift: number) => {
      let sum = 0;
      for (let c = 0; c < cells; c++) sum += a[c] * b[(c + shift + cells) % cells];
      return sum;
    };
    let best = 0;
    let bestScore = -Infinity;
    for (let shift = -reach; shift <= reach; shift++) {
      const s = score(shift);
      if (s > bestScore) {
        bestScore = s;
        best = shift;
      }
    }
    if (bestScore <= 0 || Math.abs(best) === reach) return null;
    // Parabola through the peak and its neighbours, for a resolution finer than one cell.
    const left = score(best - 1);
    const right = score(best + 1);
    const curve = left - 2 * bestScore + right;
    return curve < 0 ? best + (0.5 * (left - right)) / curve : best;
  }

  /**
   * Wave speed along the road in m/s; negative means the wave runs against the traffic.
   * Null while there is no wave to measure.
   */
  speed(): number | null {
    if (this.estimates.length < 8) return null;
    const sorted = [...this.estimates].sort((p, q) => p - q);
    return sorted[sorted.length >> 1];
  }
}
