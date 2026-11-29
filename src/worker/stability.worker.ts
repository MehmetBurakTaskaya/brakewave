import { probeStability, type DriverParams } from '../sim';

export interface SweepRequest {
  /** The driver of one lane's style; the headway is replaced row by row. */
  driver: DriverParams;
  tap: { strength: number; duration: number };
  /** Cars per km, one per column. */
  densities: number[];
  /** Seconds, one per row. */
  headways: number[];
}

export interface SweepRow {
  row: number;
  /** Leftover disturbance per column, see ProbeResult.amplitude. */
  amplitudes: number[];
  done: boolean;
}

self.onmessage = (event: MessageEvent<SweepRequest>) => {
  const { driver, tap, densities, headways } = event.data;
  headways.forEach((T, row) => {
    const amplitudes = densities.map(
      (density) => probeStability({ ...driver, T }, density, tap).amplitude,
    );
    const message: SweepRow = { row, amplitudes, done: row === headways.length - 1 };
    self.postMessage(message);
  });
};
