import type { DriverParams, StyleId } from './types';

export interface Style {
  id: StyleId;
  name: string;
  blurb: string;
  /** Multipliers applied to the typical driver set in the settings. */
  headway: number;
  reaction: number;
  accel: number;
  braking: number;
}

export const STYLES: Record<StyleId, Style> = {
  tailgaters: {
    id: 'tailgaters',
    name: 'Tailgaters',
    blurb: 'Sit close to the car in front and notice late when it slows down.',
    headway: 0.7,
    reaction: 1.25,
    accel: 1,
    braking: 1,
  },
  typical: {
    id: 'typical',
    name: 'Typical drivers',
    blurb: 'The driver described by the settings, with nothing changed.',
    headway: 1,
    reaction: 1,
    accel: 1,
    braking: 1,
  },
  smooth: {
    id: 'smooth',
    name: 'Smooth drivers',
    blurb: 'Leave a longer gap, watch the road and brake early and gently.',
    headway: 1.25,
    reaction: 0.7,
    accel: 1,
    braking: 0.8,
  },
  hesitant: {
    id: 'hesitant',
    name: 'Hesitant drivers',
    blurb: 'Keep a normal gap but are slow to react and slow to get going again.',
    headway: 1,
    reaction: 1.5,
    accel: 0.6,
    braking: 1,
  },
  pushy: {
    id: 'pushy',
    name: 'Pushy drivers',
    blurb: 'Close gap, quick reflexes, heavy on both pedals.',
    headway: 0.7,
    reaction: 0.6,
    accel: 1.6,
    braking: 1.5,
  },
};

/**
 * A smoothing car: adaptive cruise that reads the gap without a human reaction delay,
 * holds a longer headway than most people and paces itself (see below). It is the same
 * in every lane and has no driver-to-driver spread.
 */
export const SMOOTHING_CAR: Omit<DriverParams, 'v0' | 'smoothing'> = {
  T: 1.5,
  tau: 0,
  a: 1.5,
  b: 1.5,
};

/** Seconds over which a smoothing car averages the speed of the car ahead. */
export const PACE_WINDOW = 20;
/** How far above that average it lets itself go, m/s. Without it a slowed ring could never recover. */
export const PACE_ALLOWANCE = 1;
