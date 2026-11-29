import { density, maxCars } from '../sim';
import { decimal } from './format';
import { LIMITS, type AppState } from './state';

interface SliderSpec {
  id: string;
  label: string;
  min: number;
  /** A fixed maximum, or one that follows the rest of the settings. */
  max: number | ((state: AppState) => number);
  step: number;
  read: (state: AppState) => number;
  write: (state: AppState, value: number) => void;
  format: (value: number) => string;
  hint?: string | ((state: AppState) => string);
}

interface Group {
  title: string;
  note?: string;
  sliders: SliderSpec[];
}

const percent = (value: number) => `${value}%`;
const accel = (value: number) => `${decimal(value)} m/s²`;
const seconds = (value: number) => `${decimal(value)} s`;

const laneShare = (index: number, label: string): SliderSpec => ({
  id: `share-${index}`,
  label,
  min: 0,
  max: LIMITS.smoothShare[1] * 100,
  step: 5,
  read: (s) => Math.round(s.lanes[index].smoothShare * 100),
  write: (s, v) => (s.lanes[index].smoothShare = v / 100),
  format: percent,
});

const GROUPS: Group[] = [
  {
    title: 'Road',
    sliders: [
      {
        id: 'cars',
        label: 'Cars',
        min: LIMITS.cars[0],
        max: (s) => maxCars(s.config.ringLength),
        step: 1,
        read: (s) => s.config.cars,
        write: (s, v) => (s.config.cars = v),
        format: String,
        hint: (s) => `${decimal(density(s.config))} cars per km in every lane.`,
      },
      {
        id: 'ring',
        label: 'Ring length',
        min: LIMITS.ringLength[0],
        max: LIMITS.ringLength[1],
        step: 50,
        read: (s) => s.config.ringLength,
        write: (s, v) => (s.config.ringLength = v),
        format: (v) => `${v} m`,
      },
      {
        id: 'run',
        label: 'Length of a run',
        min: LIMITS.duration[0] / 60,
        max: LIMITS.duration[1] / 60,
        step: 1,
        read: (s) => s.config.duration / 60,
        write: (s, v) => (s.config.duration = v * 60),
        format: (v) => `${v} min`,
      },
    ],
  },
  {
    title: 'The typical driver',
    note: 'Each lane’s style bends these values; the list is under “How it works”.',
    sliders: [
      {
        id: 'v0',
        label: 'Desired speed',
        min: LIMITS.desiredSpeed[0],
        max: LIMITS.desiredSpeed[1],
        step: 5,
        read: (s) => s.config.desiredSpeed,
        write: (s, v) => (s.config.desiredSpeed = v),
        format: (v) => `${v} km/h`,
      },
      {
        id: 'headway',
        label: 'Time headway',
        min: LIMITS.headway[0],
        max: LIMITS.headway[1],
        step: 0.1,
        read: (s) => s.config.headway,
        write: (s, v) => (s.config.headway = v),
        format: seconds,
        hint: 'The gap a driver aims for, as seconds of travel.',
      },
      {
        id: 'reaction',
        label: 'Reaction delay',
        min: LIMITS.reaction[0],
        max: LIMITS.reaction[1],
        step: 0.05,
        read: (s) => s.config.reaction,
        write: (s, v) => (s.config.reaction = v),
        format: (v) => `${v.toFixed(2)} s`,
      },
      {
        id: 'accel',
        label: 'Maximum acceleration',
        min: LIMITS.accel[0],
        max: LIMITS.accel[1],
        step: 0.1,
        read: (s) => s.config.accel,
        write: (s, v) => (s.config.accel = v),
        format: accel,
      },
      {
        id: 'braking',
        label: 'Comfortable braking',
        min: LIMITS.braking[0],
        max: LIMITS.braking[1],
        step: 0.1,
        read: (s) => s.config.braking,
        write: (s, v) => (s.config.braking = v),
        format: accel,
      },
      {
        id: 'variability',
        label: 'Difference between drivers',
        min: 0,
        max: LIMITS.variability[1] * 100,
        step: 5,
        read: (s) => Math.round(s.config.variability * 100),
        write: (s, v) => (s.config.variability = v / 100),
        format: (v) => `± ${v}%`,
        hint: 'How far individual drivers stray from the values above.',
      },
    ],
  },
  {
    title: 'The tap on the brakes',
    sliders: [
      {
        id: 'tap-car',
        label: 'Which car',
        min: 1,
        max: (s) => s.config.cars,
        step: 1,
        read: (s) => s.config.tapCar + 1,
        write: (s, v) => (s.config.tapCar = v - 1),
        format: (v) => `no. ${v}`,
        hint: 'Counted along the road. Clicking a car taps that one instead.',
      },
      {
        id: 'tap-strength',
        label: 'How hard',
        min: LIMITS.tapStrength[0],
        max: LIMITS.tapStrength[1],
        step: 0.5,
        read: (s) => s.config.tapStrength,
        write: (s, v) => (s.config.tapStrength = v),
        format: (v) => (v === 0 ? 'not at all' : accel(v)),
      },
      {
        id: 'tap-duration',
        label: 'How long',
        min: LIMITS.tapDuration[0],
        max: LIMITS.tapDuration[1],
        step: 0.5,
        read: (s) => s.config.tapDuration,
        write: (s, v) => (s.config.tapDuration = v),
        format: seconds,
      },
    ],
  },
  {
    title: 'Smoothing cars',
    note: 'Share of cars that pace themselves on adaptive cruise instead of chasing the car ahead.',
    sliders: [laneShare(0, 'Top lane'), laneShare(1, 'Middle lane'), laneShare(2, 'Bottom lane')],
  },
];

export interface SettingsPanel {
  /** Pushes a state into the inputs, for restores from the URL, presets and resets. */
  sync(state: AppState): void;
}

export function buildSettings(
  root: HTMLElement,
  state: () => AppState,
  onChange: () => void,
): SettingsPanel {
  const syncers: Array<(state: AppState) => void> = [];

  for (const group of GROUPS) {
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = group.title;
    fieldset.append(legend);
    if (group.note) {
      const note = document.createElement('p');
      note.className = 'field-hint group-note';
      note.textContent = group.note;
      fieldset.append(note);
    }

    for (const spec of group.sliders) {
      const id = `setting-${spec.id}`;

      const field = document.createElement('div');
      field.className = 'field';

      const label = document.createElement('label');
      label.className = 'field-label';
      label.htmlFor = id;
      label.textContent = spec.label;

      const output = document.createElement('output');
      output.htmlFor = id;

      const input = document.createElement('input');
      input.type = 'range';
      input.id = id;
      input.min = String(spec.min);
      input.step = String(spec.step);

      const hint = document.createElement('p');
      hint.className = 'field-hint';

      const paint = (current: AppState) => {
        const max = typeof spec.max === 'function' ? spec.max(current) : spec.max;
        input.max = String(max);
        const value = Number(input.value);
        output.textContent = spec.format(value);
        const fill = max > spec.min ? ((value - spec.min) / (max - spec.min)) * 100 : 0;
        input.style.setProperty('--fill', `${fill}%`);
        if (spec.hint) {
          hint.textContent = typeof spec.hint === 'function' ? spec.hint(current) : spec.hint;
        }
      };

      input.addEventListener('input', () => {
        spec.write(state(), Number(input.value));
        onChange();
      });

      field.append(label, output, input);
      if (spec.hint) field.append(hint);
      fieldset.append(field);

      syncers.push((current) => {
        // The maximum goes in first, or the browser clamps the value against the old one.
        const max = typeof spec.max === 'function' ? spec.max(current) : spec.max;
        input.max = String(max);
        input.value = String(Math.round(spec.read(current) * 100) / 100);
        paint(current);
      });
    }
    root.append(fieldset);
  }

  const panel: SettingsPanel = {
    sync(current) {
      for (const sync of syncers) sync(current);
    },
  };
  panel.sync(state());
  return panel;
}
