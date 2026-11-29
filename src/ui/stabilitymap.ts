import { UNSTABLE_ABOVE } from '../sim';
import { decimal } from './format';
import { blend, fitCanvas, rgb, type Palette } from './theme';

export interface MapGrid {
  densities: number[];
  headways: number[];
  /** Row-major leftover disturbance, NaN where the probe has not run yet. */
  amplitudes: Float32Array;
}

export interface MapMarker {
  density: number;
  headway: number;
}

/** Columns: 8 to 112 cars per km. Rows: 2.6 s down to 0.5 s of headway. */
export function createGrid(): MapGrid {
  const densities = Array.from({ length: 27 }, (_, i) => 8 + i * 4);
  const headways = Array.from({ length: 22 }, (_, i) => Math.round((2.6 - i * 0.1) * 10) / 10);
  return {
    densities,
    headways,
    amplitudes: new Float32Array(densities.length * headways.length).fill(NaN),
  };
}

/** Shortest headway on the grid from which every longer one is stable at this density, or null. */
export function stableHeadway(grid: MapGrid, density: number): number | null {
  const { densities, headways, amplitudes } = grid;
  let column = 0;
  densities.forEach((d, i) => {
    if (Math.abs(d - density) < Math.abs(densities[column] - density)) column = i;
  });
  let found: number | null = null;
  for (let row = 0; row < headways.length; row++) {
    const value = amplitudes[row * densities.length + column];
    if (Number.isNaN(value)) return null;
    if (value > UNSTABLE_ABOVE) break;
    found = headways[row];
  }
  return found;
}

const LEFT = 34;
const BOTTOM = 30;
const TOP = 6;
const RIGHT = 6;

export function drawStabilityMap(
  canvas: HTMLCanvasElement,
  grid: MapGrid,
  marker: MapMarker,
  palette: Palette,
): void {
  const width = canvas.clientWidth;
  if (width === 0) return;
  const height = Math.round(Math.min(300, Math.max(200, width * 0.62)));
  const ctx = fitCanvas(canvas, width, height);
  ctx.clearRect(0, 0, width, height);

  const { densities, headways, amplitudes } = grid;
  const columns = densities.length;
  const rows = headways.length;
  const plotW = width - LEFT - RIGHT;
  const plotH = height - TOP - BOTTOM;
  const cellW = plotW / columns;
  const cellH = plotH / rows;
  const surface = rgb(palette.surface);
  const accent = rgb(palette.accent);

  ctx.fillStyle = palette.surface;
  ctx.fillRect(LEFT, TOP, plotW, plotH);

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const value = amplitudes[row * columns + column];
      if (Number.isNaN(value) || value <= UNSTABLE_ABOVE) continue;
      // From a pale wash for a ripple that will not die to full amber for stop-and-go.
      ctx.fillStyle = blend(surface, accent, 0.3 + 0.7 * Math.min(1, value));
      const x0 = Math.round(LEFT + column * cellW);
      const y0 = Math.round(TOP + row * cellH);
      const x1 = Math.round(LEFT + (column + 1) * cellW);
      const y1 = Math.round(TOP + (row + 1) * cellH);
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  }

  // Rows that are still waiting for their probes.
  ctx.fillStyle = palette.line;
  for (let row = 0; row < rows; row++) {
    if (!Number.isNaN(amplitudes[row * columns])) continue;
    for (let column = 0; column < columns; column++) {
      ctx.fillRect(
        LEFT + (column + 0.5) * cellW - 0.75,
        TOP + (row + 0.5) * cellH - 0.75,
        1.5,
        1.5,
      );
    }
  }

  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(LEFT + 0.5, TOP + 0.5, plotW - 1, plotH - 1);

  const step = densities[1] - densities[0];
  const xAt = (density: number) => LEFT + ((density - densities[0]) / step + 0.5) * cellW;
  const yAt = (headway: number) => TOP + ((headways[0] - headway) / 0.1 + 0.5) * cellH;

  ctx.font = `500 10px ${palette.fontSans}`;
  ctx.fillStyle = palette.muted;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  for (const headway of [0.5, 1, 1.5, 2, 2.5]) {
    ctx.fillText(`${decimal(headway)} s`, LEFT - 6, yAt(headway));
  }
  ctx.textBaseline = 'top';
  ctx.textAlign = 'center';
  for (const density of [20, 40, 60, 80, 100]) {
    ctx.fillText(String(density), xAt(density), TOP + plotH + 5);
  }
  ctx.textAlign = 'right';
  ctx.fillText('cars per km', LEFT + plotW, TOP + plotH + 17);
  ctx.textAlign = 'left';
  ctx.fillText('headway', LEFT, TOP + plotH + 17);

  const inside =
    marker.density >= densities[0] - step / 2 &&
    marker.density <= densities[columns - 1] + step / 2 &&
    marker.headway <= headways[0] + 0.05 &&
    marker.headway >= headways[rows - 1] - 0.05;
  const mx = Math.min(LEFT + plotW - 5, Math.max(LEFT + 5, xAt(marker.density)));
  const my = Math.min(TOP + plotH - 5, Math.max(TOP + 5, yAt(marker.headway)));
  ctx.beginPath();
  ctx.arc(mx, my, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  if (inside) {
    ctx.beginPath();
    ctx.arc(mx, my, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = palette.ink;
    ctx.fill();
  }
}
