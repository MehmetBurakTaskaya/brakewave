import './styles.css';
import {
  DT,
  PACE_ALLOWANCE,
  PACE_WINDOW,
  SMOOTHING_CAR,
  STYLES,
  STYLE_IDS,
  TAP_AT,
  createSimulation,
  density,
  styleDriver,
  type Simulation,
  type StyleId,
} from './sim';
import { buildSettings } from './ui/controls';
import { decimal, duration, kmh, ordinal, thousands } from './ui/format';
import { LaneView, SAMPLE_STEPS, TraceLog } from './ui/laneview';
import {
  createGrid,
  drawStabilityMap,
  stableHeadway,
  type MapGrid,
  type MapMarker,
} from './ui/stabilitymap';
import {
  DEFAULT_STATE,
  SPEEDS,
  cloneState,
  decodeState,
  encodeState,
  normalise,
  type AppState,
} from './ui/state';
import { initTheme, readPalette, type Palette } from './ui/theme';
import type { SweepRequest, SweepRow } from './worker/stability.worker';

const TAP_STEP = Math.round(TAP_AT / DT);
// Longest catch-up allowed in one frame. A backgrounded tab resumes where it left off
// instead of fast-forwarding through everything it missed.
const MAX_STEPS_PER_FRAME = 400;
/** Strength of a tap made by hand when the scripted one is switched off, m/s². */
const HAND_TAP = 3;

interface Lane {
  select: HTMLSelectElement;
  blurb: HTMLElement;
  average: HTMLElement;
  rank: HTMLElement;
  now: HTMLElement;
  flow: HTMLElement;
  wave: HTMLElement;
  stopped: HTMLElement;
  hard: HTMLElement;
  view: LaneView;
  sim: Simulation;
  log: TraceLog;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let state: AppState = decodeState(window.location.search);
let palette: Palette = readPalette();
let playing = !reducedMotion.matches;
let simClock = 0;
let lastFrame = 0;
let needsDraw = true;
let verdictShown = false;
let frames = 0;

// ---------------------------------------------------------------------------------------
// Lanes

const lanesRoot = $('lanes');

function build(index: number): { sim: Simulation; log: TraceLog } {
  const sim = createSimulation(state.config, state.lanes[index], state.seed);
  const log = new TraceLog(sim.count);
  log.record(sim);
  return { sim, log };
}

const lanes: Lane[] = state.lanes.map((spec, index) => {
  const article = document.createElement('article');
  article.className = 'lane';
  article.innerHTML = `
    <header class="lane-head">
      <label class="lane-pick">
        <span class="visually-hidden">Driving style for lane ${index + 1}</span>
        <select></select>
      </label>
      <p class="lane-blurb"></p>
      <div class="lane-read">
        <div class="lane-time">
          <span class="lane-rank"></span><output></output><span class="lane-unit">km/h</span>
        </div>
        <span class="lane-now"></span>
      </div>
    </header>
    <dl class="lane-stats">
      <div><dt>Flow</dt><dd data-stat="flow"></dd></div>
      <div><dt>Wave</dt><dd data-stat="wave"></dd></div>
      <div><dt>Standing still</dt><dd data-stat="stopped"></dd></div>
      <div><dt>Emergency braking</dt><dd data-stat="hard"></dd></div>
    </dl>
    <canvas class="lane-view" role="img"></canvas>`;
  lanesRoot.append(article);

  const select = article.querySelector('select')!;
  for (const id of STYLE_IDS) {
    select.add(new Option(STYLES[id].name, id, false, id === spec.style));
  }
  select.addEventListener('change', () => {
    state.lanes[index].style = select.value as StyleId;
    restartAndPlay();
  });

  const canvas = article.querySelector<HTMLCanvasElement>('.lane-view')!;
  const stat = (name: string) => article.querySelector<HTMLElement>(`[data-stat="${name}"]`)!;
  const lane: Lane = {
    select,
    blurb: article.querySelector<HTMLElement>('.lane-blurb')!,
    average: article.querySelector<HTMLElement>('.lane-time output')!,
    rank: article.querySelector<HTMLElement>('.lane-rank')!,
    now: article.querySelector<HTMLElement>('.lane-now')!,
    flow: stat('flow'),
    wave: stat('wave'),
    stopped: stat('stopped'),
    hard: stat('hard'),
    view: new LaneView(canvas),
    ...build(index),
  };

  const carUnder = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return lane.view.carAt(lane.sim, event.clientX - box.left, event.clientY - box.top);
  };
  canvas.addEventListener('pointermove', (event) => {
    canvas.style.cursor = !allDone() && carUnder(event) >= 0 ? 'pointer' : '';
  });
  canvas.addEventListener('pointerdown', (event) => {
    const car = carUnder(event);
    if (car >= 0) tapBrakes(car);
  });
  return lane;
});

const styleName = (index: number) => STYLES[state.lanes[index].style].name;

function laneLabel(index: number): string {
  const share = Math.round(state.lanes[index].smoothShare * 100);
  return share > 0 ? `${styleName(index)} with ${share}% smoothing cars` : styleName(index);
}

function allDone(): boolean {
  return lanes.every((lane) => lane.sim.done);
}

function restart(): void {
  normalise(state);
  lanes.forEach((lane, index) => {
    const spec = state.lanes[index];
    Object.assign(lane, build(index));
    lane.select.value = spec.style;
    const smoothing = lane.sim.drivers.filter((d) => d.smoothing).length;
    lane.blurb.textContent =
      STYLES[spec.style].blurb +
      (smoothing > 0 ? ` ${smoothing} of the ${lane.sim.count} are smoothing cars.` : '');
    lane.rank.textContent = '';
    delete lane.rank.dataset.rank;
    lane.view.canvas.setAttribute(
      'aria-label',
      `Road and space-time diagram for ${laneLabel(index)}`,
    );
  });
  simClock = 0;
  verdictShown = false;
  needsDraw = true;
  renderVerdict();
  updateReadouts();
  syncTransport();
  syncUrl();
  refreshMaps();
}

function stepLane(lane: Lane, targetStep: number): void {
  const { sim, log } = lane;
  const scripted = state.config.tapStrength > 0;
  while (!sim.done && sim.steps < targetStep) {
    if (scripted && sim.steps === TAP_STEP) {
      log.taps.push({
        time: sim.time,
        place: sim.position[state.config.tapCar] % sim.ringLength,
      });
    }
    sim.step();
    if (sim.steps % SAMPLE_STEPS === 0) log.record(sim);
  }
}

/** The same driver brakes in every lane, since the lanes share their drivers. */
function tapBrakes(car = state.config.tapCar): void {
  if (allDone()) return;
  const strength = state.config.tapStrength > 0 ? state.config.tapStrength : HAND_TAP;
  for (const lane of lanes) {
    if (lane.sim.done || car >= lane.sim.count) continue;
    lane.sim.tap(car, strength, state.config.tapDuration);
    lane.log.taps.push({
      time: lane.sim.time,
      place: lane.sim.position[car] % lane.sim.ringLength,
    });
  }
  needsDraw = true;
}

function skipToEnd(): void {
  for (const lane of lanes) stepLane(lane, Infinity);
  simClock = Math.max(...lanes.map((lane) => lane.sim.steps));
  playing = false;
  needsDraw = true;
  syncTransport();
}

function waveText(sim: Simulation): string {
  const speed = sim.wave.speed();
  if (speed === null) return 'none';
  const value = Math.round(Math.abs(speed) * 3.6);
  if (value === 0) return 'standing';
  return `${value} km/h ${speed < 0 ? 'backwards' : 'forwards'}`;
}

function updateReadouts(): void {
  const done = allDone();
  const ranked = lanes.map((lane) => lane.sim.meanSpeed()).sort((a, b) => b - a);

  for (const lane of lanes) {
    const { sim } = lane;
    lane.average.textContent = kmh(sim.meanSpeed());
    lane.now.textContent = `set off at ${kmh(sim.cruiseSpeed)}, now ${kmh(sim.currentSpeed())}`;
    lane.flow.textContent = `${thousands(sim.flow())} cars/h`;
    lane.wave.textContent = waveText(sim);
    const stopped = sim.meanStopped();
    lane.stopped.textContent = stopped < 0.5 ? 'never' : `${duration(stopped)} per car`;
    lane.hard.textContent =
      sim.emergencyStops === 0
        ? 'never'
        : sim.emergencyStops === 1
          ? 'once'
          : `${sim.emergencyStops} times`;
    if (done) {
      const rank = ranked.findIndex((speed) => Math.abs(speed - sim.meanSpeed()) < 1e-9);
      lane.rank.textContent = ordinal(rank);
      lane.rank.dataset.rank = String(rank);
    }
  }
}

function renderVerdict(): void {
  const line = $('verdict-line');
  const detail = $('verdict-detail');
  const minutes = decimal(state.config.duration / 60);

  if (!allDone()) {
    line.dataset.pending = '';
    line.textContent = `The verdict lands after ${minutes} minutes on the road.`;
    detail.textContent = '';
    return;
  }
  delete line.dataset.pending;

  const order = lanes.map((_, index) => index);
  order.sort((p, q) => lanes[q].sim.meanSpeed() - lanes[p].sim.meanSpeed());
  const first = lanes[order[0]].sim;
  const km = (sim: Simulation) => decimal((sim.meanSpeed() * sim.time) / 1000);

  const spread = first.meanSpeed() - lanes[order[2]].sim.meanSpeed();
  if (spread < 0.005) {
    const calm = lanes.every((lane) => lane.sim.wave.speed() === null);
    line.textContent = `A dead heat: ${kmh(first.meanSpeed())} km/h in every lane.`;
    detail.textContent = calm
      ? 'Nothing grew. Either nobody braked, or this road is quiet enough that every lane shrugged it off.'
      : 'Whatever happened, it happened the same way three times.';
    return;
  }

  line.textContent = `${laneLabel(order[0])} got furthest: ${km(first)} km each in ${minutes} minutes.`;

  const parts: string[] = [];
  const firstStopped = first.meanStopped();
  parts.push(
    `That is ${kmh(first.meanSpeed())} km/h on average` +
      (firstStopped < 0.5
        ? ' without anyone standing still'
        : `, with every car stopped for ${duration(firstStopped)}`) +
      '.',
  );
  for (const index of order.slice(1)) {
    const sim = lanes[index].sim;
    const lost = sim.cruiseSpeed - sim.meanSpeed() > 1 / 3.6;
    const stopped = sim.meanStopped();
    parts.push(
      `${laneLabel(index)} ` +
        (lost
          ? `set off at ${kmh(sim.cruiseSpeed)} km/h and averaged ${kmh(sim.meanSpeed())}`
          : `held ${kmh(sim.meanSpeed())} km/h`) +
        (stopped >= 0.5 ? `, with every car stopped for ${duration(stopped)}` : '') +
        '.',
    );
  }
  const waves = lanes
    .map((lane) => lane.sim.wave.speed())
    .filter((speed): speed is number => speed !== null && speed < 0)
    .map((speed) => Math.round(-speed * 3.6));
  if (waves.length > 0) {
    const low = Math.min(...waves);
    const high = Math.max(...waves);
    parts.push(
      `No car ever reversed, yet the jam${waves.length > 1 ? 's' : ''} travelled backwards at ` +
        (low === high ? `${low}` : `${low} to ${high}`) +
        ' km/h.',
    );
  }
  detail.textContent = parts.join(' ');
}

// ---------------------------------------------------------------------------------------
// Drawing

function draw(stepFraction: number): void {
  const lead = playing && !reducedMotion.matches ? stepFraction * DT : 0;
  for (const lane of lanes) {
    const marked = state.config.tapCar < lane.sim.count ? state.config.tapCar : -1;
    lane.view.draw(lane.sim, lane.log, palette, lane.sim.done ? 0 : lead, marked);
  }
}

function frame(now: number): void {
  const elapsed = Math.min(100, now - lastFrame);
  lastFrame = now;

  if (playing) {
    const before = Math.floor(simClock);
    simClock += ((elapsed / 1000) * state.speed) / DT;
    if (simClock - before > MAX_STEPS_PER_FRAME) simClock = before + MAX_STEPS_PER_FRAME;
    const target = Math.floor(simClock);
    for (const lane of lanes) stepLane(lane, target);
    needsDraw = true;
  }

  if (needsDraw) {
    needsDraw = false;
    draw(simClock - Math.floor(simClock));
    const done = allDone();
    // Ten updates a second is as fast as the figures can be read.
    if (done || !playing || frames++ % 6 === 0) updateReadouts();
    if (done && !verdictShown) {
      verdictShown = true;
      playing = false;
      renderVerdict();
      syncTransport();
    }
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------------------
// Transport

const playButton = $<HTMLButtonElement>('play');
const seedInput = $<HTMLInputElement>('seed');
const speedOutput = $('speed');

function syncTransport(): void {
  const done = allDone();
  playButton.textContent = playing ? 'Pause' : done ? 'Replay' : 'Play';
  speedOutput.textContent = `${state.speed}×`;
  seedInput.value = String(state.seed);
  $<HTMLButtonElement>('slower').disabled = state.speed === SPEEDS[0];
  $<HTMLButtonElement>('faster').disabled = state.speed === SPEEDS[SPEEDS.length - 1];
  $<HTMLButtonElement>('skip').disabled = done;
  $<HTMLButtonElement>('tap').disabled = done;
}

function togglePlay(): void {
  if (allDone()) {
    restart();
    playing = true;
  } else {
    playing = !playing;
  }
  needsDraw = true;
  syncTransport();
}

function restartAndPlay(): void {
  restart();
  playing = !reducedMotion.matches;
  syncTransport();
}

function changeSpeed(direction: 1 | -1): void {
  const index = SPEEDS.indexOf(state.speed as (typeof SPEEDS)[number]);
  state.speed = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, index + direction))];
  syncTransport();
  syncUrl();
}

function newSeed(): void {
  state.seed = Math.floor(Math.random() * 1_000_000);
  restartAndPlay();
}

playButton.addEventListener('click', togglePlay);
$('restart').addEventListener('click', restartAndPlay);
$('tap').addEventListener('click', () => tapBrakes());
$('skip').addEventListener('click', skipToEnd);
$('slower').addEventListener('click', () => changeSpeed(-1));
$('faster').addEventListener('click', () => changeSpeed(1));
$('reseed').addEventListener('click', newSeed);
seedInput.addEventListener('change', () => {
  const value = Math.round(Number(seedInput.value));
  state.seed = Number.isFinite(value) ? Math.min(999999, Math.max(0, value)) : state.seed;
  restartAndPlay();
});

// ---------------------------------------------------------------------------------------
// Settings and presets

const settings = buildSettings(
  $('settings'),
  () => state,
  () => {
    normalise(state);
    // One slider can move another's limit (ring length caps the number of cars).
    settings.sync(state);
    // Dragging a slider on a finished run should show the new run, not a frozen first frame.
    restartAndPlay();
  },
);

function applyState(next: AppState): void {
  state = next;
  normalise(state);
  settings.sync(state);
  restartAndPlay();
}

$('reset').addEventListener('click', () => {
  const next = cloneState(DEFAULT_STATE);
  next.lanes = cloneState(state).lanes;
  next.lanes.forEach((lane) => (lane.smoothShare = 0));
  next.seed = state.seed;
  next.speed = state.speed;
  applyState(next);
});

const PRESETS: Record<string, (next: AppState) => void> = {
  default: () => {},
  absorb: (next) => {
    next.lanes = [
      { style: 'typical', smoothShare: 0 },
      { style: 'typical', smoothShare: 0.1 },
      { style: 'typical', smoothShare: 0.2 },
    ];
  },
  reflexes: (next) => {
    next.lanes[1].style = 'pushy';
  },
  quiet: (next) => {
    next.config.cars = Math.round(next.config.cars / 2);
    next.config.tapCar = Math.round(next.config.tapCar / 2);
  },
  untouched: (next) => {
    next.config.tapStrength = 0;
  },
};

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-preset]')) {
  button.addEventListener('click', () => {
    const next = cloneState(DEFAULT_STATE);
    next.speed = state.speed;
    PRESETS[button.dataset.preset!](next);
    applyState(next);
    $('stage').scrollIntoView({ block: 'start', behavior: 'auto' });
  });
}

$('copy-link').addEventListener('click', async () => {
  const button = $('copy-link');
  const original = 'Copy link to this setup';
  window.history.replaceState(null, '', `?${encodeState(state)}`);
  try {
    await navigator.clipboard.writeText(window.location.href);
    button.textContent = 'Link copied';
  } catch {
    button.textContent = 'Copy it from the address bar';
  }
  window.setTimeout(() => (button.textContent = original), 2000);
});

const settingsDetails = $<HTMLDetailsElement>('settings-details');
const wide = window.matchMedia('(min-width: 62rem)');
settingsDetails.open = wide.matches;
wide.addEventListener('change', () => {
  if (wide.matches) settingsDetails.open = true;
});

let urlTimer = 0;
function syncUrl(): void {
  window.clearTimeout(urlTimer);
  // Debounced: a slider drag would otherwise hit the browser's history rate limit.
  urlTimer = window.setTimeout(() => {
    window.history.replaceState(null, '', `?${encodeState(state)}`);
  }, 200);
}

// ---------------------------------------------------------------------------------------
// Stability maps

const mapsRoot = $('maps');
const mapStatus = $('map-status');
const mapSummary = $('map-summary');

const maps = lanes.map(() => {
  const figure = document.createElement('figure');
  figure.className = 'map';
  figure.innerHTML = `
    <figcaption><span class="map-name"></span><span class="map-note"></span></figcaption>
    <canvas role="img"></canvas>`;
  mapsRoot.append(figure);
  return {
    name: figure.querySelector<HTMLElement>('.map-name')!,
    note: figure.querySelector<HTMLElement>('.map-note')!,
    canvas: figure.querySelector<HTMLCanvasElement>('canvas')!,
    grid: createGrid() as MapGrid,
    rows: 0,
    worker: null as Worker | null,
  };
});

let mapKey = '';
let mapRunning = false;
let mapStyles: StyleId[] = state.lanes.map((lane) => lane.style);

/** Everything a sweep depends on. Density and headway are the axes, so they are not in here. */
function mapKeyNow(): string {
  const c = state.config;
  return JSON.stringify([
    state.lanes.map((lane) => lane.style),
    c.desiredSpeed,
    c.reaction,
    c.accel,
    c.braking,
    c.tapStrength,
    c.tapDuration,
  ]);
}

function mapMarker(index: number): MapMarker {
  return {
    density: density(state.config),
    headway: state.config.headway * STYLES[state.lanes[index].style].headway,
  };
}

function drawMaps(): void {
  maps.forEach((map, index) => drawStabilityMap(map.canvas, map.grid, mapMarker(index), palette));
}

function describeMaps(): void {
  const perKm = density(state.config);
  maps.forEach((map, index) => {
    const driver = styleDriver(state.config, mapStyles[index]);
    map.name.textContent = STYLES[mapStyles[index]].name;
    map.note.textContent = `${decimal(driver.tau, 2)} s to react, ${decimal(driver.a)} m/s² up, ${decimal(driver.b)} m/s² down`;
    const marker = mapMarker(index);
    map.canvas.setAttribute(
      'aria-label',
      `Stability of ${STYLES[mapStyles[index]].name} by density and headway. This lane is at ${decimal(marker.density)} cars per km and ${decimal(marker.headway, 2)} s.`,
    );
  });

  if (mapRunning || mapKey === '' || mapKey !== mapKeyNow()) {
    mapSummary.textContent = '';
    return;
  }
  const sentences = maps.map((map, index) => {
    const keeps = mapMarker(index).headway;
    const needs = stableHeadway(map.grid, perKm);
    const name = STYLES[mapStyles[index]].name;
    if (needs === null) {
      return `${name} keep ${decimal(keeps, 2)} s, and no headway on the map is long enough for reflexes like theirs.`;
    }
    return needs <= keeps + 1e-9
      ? `${name} keep ${decimal(keeps, 2)} s and need ${decimal(needs)} s, so they are in the clear.`
      : `${name} keep ${decimal(keeps, 2)} s and would need ${decimal(needs)} s.`;
  });
  mapSummary.textContent =
    `At ${decimal(perKm)} cars per km: ${sentences.join(' ')} ` +
    'The maps are for identical drivers; the lanes above add the spread between people and any smoothing cars.';
}

/** Called whenever the setup changes: markers move at once, old sweeps are dimmed. */
function refreshMaps(): void {
  const stale = mapKey !== '' && mapKey !== mapKeyNow();
  mapsRoot.toggleAttribute('data-stale', stale);
  if (stale && !mapRunning) {
    mapStatus.textContent = 'Settings changed since this sweep. Run it again to update.';
  }
  describeMaps();
  drawMaps();
}

function runSweep(): void {
  mapKey = mapKeyNow();
  mapRunning = true;
  mapStyles = state.lanes.map((lane) => lane.style);
  mapsRoot.removeAttribute('data-stale');

  const tap =
    state.config.tapStrength > 0
      ? { strength: state.config.tapStrength, duration: state.config.tapDuration }
      : { strength: HAND_TAP, duration: state.config.tapDuration };
  let total = 0;

  const report = () => {
    const done = maps.reduce((sum, map) => sum + map.rows * map.grid.densities.length, 0);
    if (done < total) {
      mapStatus.textContent = `${done} of ${total} rings tested`;
      return;
    }
    mapRunning = false;
    mapStatus.textContent = `${total} rings tested with the reflexes set above.`;
    refreshMaps();
  };

  maps.forEach((map, index) => {
    map.worker?.terminate();
    map.grid = createGrid();
    map.rows = 0;
    total += map.grid.amplitudes.length;
    // One worker per lane, so the three maps fill in side by side.
    const worker = new Worker(new URL('./worker/stability.worker.ts', import.meta.url), {
      type: 'module',
    });
    map.worker = worker;
    worker.onmessage = (event: MessageEvent<SweepRow>) => {
      const { row, amplitudes, done } = event.data;
      map.grid.amplitudes.set(amplitudes, row * map.grid.densities.length);
      map.rows = row + 1;
      drawStabilityMap(map.canvas, map.grid, mapMarker(index), palette);
      if (done) {
        worker.terminate();
        map.worker = null;
      }
      report();
    };
    worker.onerror = () => {
      mapRunning = false;
      mapStatus.textContent = 'The sweep stopped with an error. Reload the page and run it again.';
    };
    const request: SweepRequest = {
      driver: styleDriver(state.config, mapStyles[index]),
      tap,
      densities: map.grid.densities,
      headways: map.grid.headways,
    };
    worker.postMessage(request);
  });

  describeMaps();
  report();
}

$('map-run').addEventListener('click', runSweep);

// The first sweep starts by itself, but only once the maps are about to be seen.
const firstLook = new IntersectionObserver(
  (entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      firstLook.disconnect();
      if (mapKey === '') runSweep();
    }
  },
  { rootMargin: '200px' },
);
firstLook.observe(mapsRoot);

// ---------------------------------------------------------------------------------------
// The parts of "How it works" that would otherwise drift away from the code

const times = (factor: number) => (factor === 1 ? '—' : `× ${decimal(factor, 2)}`);
$('style-table').querySelector('tbody')!.innerHTML = STYLE_IDS.map((id) => {
  const s = STYLES[id];
  return `<tr><th scope="row">${s.name}</th><td>${times(s.headway)}</td><td>${times(s.reaction)}</td><td>${times(s.accel)}</td><td>${times(s.braking)}</td></tr>`;
}).join('');

$('smoothing-note').textContent =
  `A smoothing car follows the same rule with no reaction delay, a headway of ${decimal(SMOOTHING_CAR.T)} s ` +
  `and one extra habit: it keeps a running average of the speed of the car ahead over about ${PACE_WINDOW} seconds ` +
  `and will not go more than ${decimal(PACE_ALLOWANCE * 3.6)} km/h faster than that. Instead of sprinting into the back of the next ` +
  'queue it rolls up slowly, and the gap it leaves open absorbs the stop. Which cars are smoothing cars is ' +
  'decided by the seed, and raising the share only ever adds to them.';

// ---------------------------------------------------------------------------------------
// Theme, resize, keyboard

const toggleTheme = initTheme(() => {
  palette = readPalette();
  for (const lane of lanes) lane.view.invalidate();
  needsDraw = true;
  $('theme-label').textContent =
    document.documentElement.dataset.theme === 'dark' ? 'Light' : 'Dark';
  drawMaps();
});
$('theme-toggle').addEventListener('click', toggleTheme);

new ResizeObserver(() => {
  needsDraw = true;
  drawMaps();
}).observe(lanesRoot);

const shortcuts = $<HTMLDialogElement>('shortcuts');
$('shortcuts-open').addEventListener('click', () => shortcuts.showModal());

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || shortcuts.open) return;
  const target = event.target as HTMLElement;
  const typing =
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && target.type !== 'range');
  if (typing) return;
  // Space on a focused button should press that button, not toggle playback as well.
  if (event.key === ' ' && target instanceof HTMLButtonElement) return;

  switch (event.key.toLowerCase()) {
    case ' ':
      event.preventDefault();
      togglePlay();
      break;
    case 'b':
      tapBrakes();
      break;
    case 'r':
      restartAndPlay();
      break;
    case 'n':
      newSeed();
      break;
    case 's':
      skipToEnd();
      break;
    case '[':
      changeSpeed(-1);
      break;
    case ']':
      changeSpeed(1);
      break;
    case 'm':
      runSweep();
      break;
    case 't':
      toggleTheme();
      break;
    case '?':
      shortcuts.showModal();
      break;
  }
});

// ---------------------------------------------------------------------------------------

restart();
syncTransport();
// The URL only gains a query string once the visitor changes something.
window.clearTimeout(urlTimer);
document.fonts.ready.then(() => {
  palette = readPalette();
  needsDraw = true;
  drawMaps();
});
requestAnimationFrame((now) => {
  lastFrame = now;
  requestAnimationFrame(frame);
});
