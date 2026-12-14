/** Keeps the last few seconds of timings and reports the middle value, which ignores one-off stalls. */

const KEEP = 60;

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? 0 : sorted[Math.floor(sorted.length / 2)];
}

export function push(values: number[], value: number): void {
  values.push(value);
  if (values.length > KEEP) values.shift();
}
