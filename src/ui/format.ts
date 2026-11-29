/** Metres per second to whole km/h. */
export function kmh(metresPerSecond: number): string {
  return String(Math.round(metresPerSecond * 3.6));
}

/** Durations in words, for sentences where 0:47 would read as a time of day. */
export function duration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m === 0) return `${s} s`;
  return s === 0 ? `${m} min` : `${m} min ${s} s`;
}

export function ordinal(rank: number): string {
  return ['1st', '2nd', '3rd'][rank] ?? `${rank + 1}th`;
}

/** 1485 becomes "1 485", with a thin non-breaking space so the figure never wraps. */
export function thousands(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function decimal(value: number, digits = 1): string {
  const text = value.toFixed(digits);
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text;
}
