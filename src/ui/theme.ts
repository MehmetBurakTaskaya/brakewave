export interface Palette {
  paper: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  fontSans: string;
}

export function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    paper: read('--paper'),
    surface: read('--surface'),
    ink: read('--ink'),
    muted: read('--muted'),
    line: read('--line'),
    accent: read('--accent'),
    fontSans: read('--font-sans'),
  };
}

const STORAGE_KEY = 'theme';

export function initTheme(onChange: () => void): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked; the system preference still applies.
  }

  const apply = (theme: string) => {
    document.documentElement.dataset.theme = theme;
    onChange();
  };
  apply(stored ?? (media.matches ? 'dark' : 'light'));

  media.addEventListener('change', (event) => {
    if (!stored) apply(event.matches ? 'dark' : 'light');
  });

  return () => {
    stored = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(STORAGE_KEY, stored);
    } catch {
      // Same as above: the toggle still works for this visit.
    }
    apply(stored);
  };
}

/** Sizes a canvas for the device pixel ratio and returns a context scaled to CSS pixels. */
export function fitCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): CanvasRenderingContext2D {
  const ratio = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.round(width * ratio);
  const h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.height = `${height}px`;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

export type Rgb = [number, number, number];

export function rgb(hex: string): Rgb {
  const value = parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** CSS colour between `from` (at 0) and `to` (at 1), with its own opacity. */
export function blend(from: Rgb, to: Rgb, amount: number, alpha = 1): string {
  const t = Math.min(1, Math.max(0, amount));
  const channel = (i: number) => Math.round(from[i] + (to[i] - from[i]) * t);
  return `rgb(${channel(0)} ${channel(1)} ${channel(2)} / ${alpha})`;
}
