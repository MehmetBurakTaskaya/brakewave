import { FREE_EXPONENT, MIN_GAP, type DriverParams } from './types';

/**
 * Intelligent Driver Model (Treiber, Hennecke and Helbing, 2000).
 * `speed` is the driver's own speed, `gap` the bumper-to-bumper distance to the car ahead
 * and `closing` how much faster the driver is than that car.
 */
export function idmAcceleration(
  speed: number,
  gap: number,
  closing: number,
  p: DriverParams,
): number {
  const desiredGap =
    MIN_GAP + Math.max(0, speed * p.T + (speed * closing) / (2 * Math.sqrt(p.a * p.b)));
  const free = Math.pow(speed / p.v0, FREE_EXPONENT);
  // The gap is floored so the interaction term stays finite if two cars ever touch.
  const interaction = desiredGap / Math.max(gap, 0.1);
  return p.a * (1 - free - interaction * interaction);
}

/** Gap at which a driver neither accelerates nor brakes when everyone moves at `speed`. */
export function equilibriumGap(speed: number, p: DriverParams): number {
  const free = Math.pow(speed / p.v0, FREE_EXPONENT);
  return (MIN_GAP + speed * p.T) / Math.sqrt(Math.max(1e-12, 1 - free));
}

/**
 * The one speed at which all drivers can share `roadForGaps` metres of empty road with
 * nobody accelerating. The total gap grows with speed without bound, so bisection is enough.
 */
export function equilibriumSpeed(drivers: readonly DriverParams[], roadForGaps: number): number {
  let low = 0;
  let high = Math.min(...drivers.map((d) => d.v0)) * (1 - 1e-9);
  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    let total = 0;
    for (const d of drivers) total += equilibriumGap(mid, d);
    if (total > roadForGaps) high = mid;
    else low = mid;
  }
  return (low + high) / 2;
}
