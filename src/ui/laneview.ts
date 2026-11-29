import { CAR_LENGTH, DT, type Simulation } from '../sim';
import { blend, fitCanvas, rgb, type Palette } from './theme';

/** Simulation steps between two rows of the space-time diagram: one row per half second. */
export const SAMPLE_STEPS = Math.round(0.5 / DT);

const GUTTER = 38;
const ROAD_TOP = 12;
const ROAD_HEIGHT = 18;
const PLOT_TOP = ROAD_TOP + ROAD_HEIGHT + 8;
const AXIS_HEIGHT = 16;
const LEVELS = 12;

/**
 * How "held up" a car is, from 0 (at or near the speed the lane cruised at before the tap)
 * to 1 (crawling or stopped). This one number picks the colour everywhere: ink at 0, amber at 1.
 */
export function slowness(speed: number, cruise: number): number {
  const t = (0.8 - speed / Math.max(cruise, 0.1)) / 0.6;
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** Positions and speeds of every car twice a second, plus where each brake tap happened. */
export class TraceLog {
  readonly cars: number;
  samples = 0;
  readonly taps: Array<{ time: number; place: number }> = [];
  private data: Float32Array;

  constructor(cars: number) {
    this.cars = cars;
    this.data = new Float32Array(cars * 2 * 256);
  }

  record(sim: Simulation): void {
    const width = this.cars * 2;
    if ((this.samples + 1) * width > this.data.length) {
      const grown = new Float32Array(this.data.length * 2);
      grown.set(this.data);
      this.data = grown;
    }
    const base = this.samples * width;
    for (let i = 0; i < this.cars; i++) {
      this.data[base + 2 * i] = sim.position[i] % sim.ringLength;
      this.data[base + 2 * i + 1] = sim.speed[i];
    }
    this.samples++;
  }

  place(sample: number, car: number): number {
    return this.data[(sample * this.cars + car) * 2];
  }

  speed(sample: number, car: number): number {
    return this.data[(sample * this.cars + car) * 2 + 1];
  }
}

export function plotHeight(width: number): number {
  return width < 520 ? 150 : 210;
}

/**
 * One lane: the road as a strip on top (the ring cut open, cars leave on the right and
 * come back on the left) and, directly under it on the same horizontal scale, the
 * space-time diagram of everything that has happened on that road so far.
 */
export class LaneView {
  /** The diagram is kept here and only extended, so a frame costs one new row, not all of them. */
  private readonly buffer = document.createElement('canvas');
  private drawn = 0;
  private key = '';
  private log: TraceLog | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {}

  /** Forces the diagram to be redrawn from the log, after a theme change for instance. */
  invalidate(): void {
    this.key = '';
  }

  /** Car under a pointer position given in CSS pixels relative to the canvas, or -1. */
  carAt(sim: Simulation, x: number, y: number): number {
    if (y < 0 || y > PLOT_TOP) return -1;
    const width = this.canvas.clientWidth - GUTTER;
    const scale = width / sim.ringLength;
    const metres = (x - GUTTER) / scale;
    let best = -1;
    let bestDistance = 14 / scale;
    for (let i = 0; i < sim.count; i++) {
      const centre = (sim.position[i] + CAR_LENGTH / 2) % sim.ringLength;
      const direct = Math.abs(centre - metres);
      const distance = Math.min(direct, sim.ringLength - direct);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    return best;
  }

  draw(
    sim: Simulation,
    log: TraceLog,
    palette: Palette,
    /** Seconds since the last simulation step, to place cars between two steps. */
    lead: number,
    /** The car picked in the settings, marked so it can be found before it brakes. */
    marked: number,
  ): void {
    const { canvas } = this;
    const width = canvas.clientWidth;
    if (width === 0) return;
    const plotH = plotHeight(width);
    const height = PLOT_TOP + plotH + AXIS_HEIGHT;
    const ctx = fitCanvas(canvas, width, height);
    const ratio = canvas.width / width;
    const plotW = width - GUTTER;
    const scale = plotW / sim.ringLength;
    const ink = rgb(palette.ink);
    const accent = rgb(palette.accent);

    ctx.clearRect(0, 0, width, height);

    // Space-time diagram, extended in its buffer and copied across.
    const key = [canvas.width, plotH, palette.ink, palette.accent, sim.duration].join('|');
    if (key !== this.key || log !== this.log || log.samples < this.drawn) {
      this.key = key;
      this.log = log;
      this.drawn = 0;
      this.buffer.width = Math.round(plotW * ratio);
      this.buffer.height = Math.round(plotH * ratio);
    }
    this.extend(log, sim, plotW, plotH, ratio, ink, accent);

    ctx.fillStyle = palette.surface;
    ctx.fillRect(GUTTER, PLOT_TOP, plotW, plotH);
    ctx.drawImage(this.buffer, GUTTER, PLOT_TOP, plotW, plotH);
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(GUTTER + 0.5, PLOT_TOP + 0.5, plotW - 1, plotH - 1);

    // Time axis in the gutter.
    const yAt = (time: number) => PLOT_TOP + (time / sim.duration) * plotH;
    ctx.font = `500 10px ${palette.fontSans}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.muted;
    const every = sim.duration > 360 ? 120 : 60;
    for (let t = 0; t <= sim.duration; t += every) {
      const y = Math.min(yAt(t), PLOT_TOP + plotH - 5);
      ctx.fillText(t === 0 ? 'start' : `${t / 60} min`, GUTTER - 6, Math.max(y, PLOT_TOP + 5));
      ctx.globalAlpha = 0.5;
      ctx.fillRect(GUTTER - 3, Math.round(yAt(t)) - (t === 0 ? 0 : 1), 3, 1);
      ctx.globalAlpha = 1;
    }

    // Where the brakes were tapped: the only cause anywhere on the diagram.
    for (const tap of log.taps) {
      const x = GUTTER + tap.place * scale;
      const y = yAt(tap.time);
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 2.75, 0, Math.PI * 2);
      ctx.fillStyle = palette.ink;
      ctx.fill();
    }

    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.muted;
    const axisY = PLOT_TOP + plotH + 4;
    ctx.textAlign = 'left';
    ctx.fillText('0 m', GUTTER, axisY);
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(sim.ringLength)} m, then round again`, width, axisY);
    if (plotW > 420) {
      ctx.textAlign = 'center';
      ctx.fillText('direction of travel →', GUTTER + plotW / 2, axisY);
    }

    // Road.
    ctx.fillStyle = palette.surface;
    ctx.fillRect(GUTTER, ROAD_TOP, plotW, ROAD_HEIGHT);
    ctx.fillStyle = palette.line;
    ctx.fillRect(GUTTER, ROAD_TOP, plotW, 1);
    ctx.fillRect(GUTTER, ROAD_TOP + ROAD_HEIGHT - 1, plotW, 1);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.muted;
    ctx.fillText('now', GUTTER - 6, ROAD_TOP + ROAD_HEIGHT / 2);

    ctx.save();
    ctx.beginPath();
    ctx.rect(GUTTER, 0, plotW, PLOT_TOP);
    ctx.clip();
    const carLength = Math.max(3, CAR_LENGTH * scale - 1);
    const carHeight = 8;
    const carY = ROAD_TOP + (ROAD_HEIGHT - carHeight) / 2;
    for (let i = 0; i < sim.count; i++) {
      const metres = (sim.position[i] + sim.speed[i] * lead) % sim.ringLength;
      const slow = slowness(sim.speed[i], sim.cruiseSpeed);
      const colour = blend(ink, accent, slow);
      const hollow = sim.drivers[i].smoothing;
      const braking = sim.tapUntil[i] > sim.time;
      // A car crossing the cut is drawn at both ends.
      for (const x of [metres * scale, metres * scale - plotW]) {
        if (x + carLength < 0) continue;
        const left = GUTTER + x;
        ctx.beginPath();
        ctx.roundRect(left, carY, carLength, carHeight, Math.min(2.5, carLength / 2));
        if (hollow) {
          ctx.fillStyle = palette.surface;
          ctx.fill();
          ctx.strokeStyle = colour;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else {
          ctx.fillStyle = colour;
          ctx.fill();
        }
        if (braking) {
          ctx.beginPath();
          ctx.roundRect(left - 2.5, carY - 2.5, carLength + 5, carHeight + 5, 4);
          ctx.strokeStyle = palette.accent;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        if (i === marked) {
          const mid = left + carLength / 2;
          ctx.beginPath();
          ctx.moveTo(mid - 4, 2);
          ctx.lineTo(mid + 4, 2);
          ctx.lineTo(mid, 8.5);
          ctx.closePath();
          ctx.fillStyle = braking ? palette.accent : palette.ink;
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  private extend(
    log: TraceLog,
    sim: Simulation,
    plotW: number,
    plotH: number,
    ratio: number,
    ink: [number, number, number],
    accent: [number, number, number],
  ): void {
    if (log.samples - this.drawn < 1) return;
    const ctx = this.buffer.getContext('2d')!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineCap = 'butt';

    const xScale = plotW / sim.ringLength;
    const yScale = plotH / (sim.duration / (SAMPLE_STEPS * DT));
    const half = sim.ringLength / 2;
    const paths = Array.from({ length: LEVELS }, () => new Path2D());

    const from = Math.max(1, this.drawn);
    for (let s = from; s < log.samples; s++) {
      const y0 = (s - 1) * yScale;
      const y1 = s * yScale;
      for (let i = 0; i < log.cars; i++) {
        const a = log.place(s - 1, i);
        const b = log.place(s, i);
        const level = Math.min(
          LEVELS - 1,
          Math.floor(slowness(log.speed(s, i), sim.cruiseSpeed) * LEVELS),
        );
        const path = paths[level];
        if (b < a - half) {
          // The car went round the end of the strip between the two samples.
          const span = b + sim.ringLength - a;
          const yCut = y0 + ((sim.ringLength - a) / span) * (y1 - y0);
          path.moveTo(a * xScale, y0);
          path.lineTo(plotW, yCut);
          path.moveTo(0, yCut);
          path.lineTo(b * xScale, y1);
        } else {
          path.moveTo(a * xScale, y0);
          path.lineTo(b * xScale, y1);
        }
      }
    }
    for (let level = 0; level < LEVELS; level++) {
      const t = level / (LEVELS - 1);
      // Free-moving cars leave a faint trace; the slower a car, the heavier and more amber.
      ctx.strokeStyle = blend(ink, accent, Math.min(1, t * 1.6), 0.2 + 0.8 * Math.min(1, t * 1.6));
      ctx.lineWidth = 0.9 + 0.9 * t;
      ctx.stroke(paths[level]);
    }
    this.drawn = log.samples;
  }
}
