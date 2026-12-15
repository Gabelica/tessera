// Chart drawing shared by the sensor card's sparkline and the graph card: bucketing and SVG line paths.
import type { Point } from "./history";

/**
 * Averages points into `count` equal time buckets between `start` and `end`. An empty bucket keeps the value
 * before it (states are steps), and buckets before the first point take the first value.
 */
export function bucket(points: Point[], start: number, end: number, count: number): number[] {
  if (points.length === 0 || count < 1 || end <= start) return [];
  const sums = new Array<number>(count).fill(0);
  const counts = new Array<number>(count).fill(0);
  const size = (end - start) / count;
  let before: number | undefined;
  for (const p of points) {
    if (p.t < start) {
      before = p.v;
      continue;
    }
    const i = Math.min(count - 1, Math.floor((p.t - start) / size));
    sums[i] += p.v;
    counts[i]++;
  }
  const out: number[] = [];
  let last = before ?? points.find((p) => p.t >= start)?.v ?? points[points.length - 1].v;
  for (let i = 0; i < count; i++) {
    if (counts[i]) last = sums[i] / counts[i];
    out.push(last);
  }
  return out;
}

/** The SVG path of a line through evenly spaced values, smoothed with curves through the midpoints. */
export function linePath(values: number[], width: number, height: number, min: number, max: number, padding = 0): string {
  if (values.length === 0) return "";
  const span = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const y = (v: number) => padding + (1 - (v - min) / span) * (height - padding * 2);
  const pts = values.map((v, i) => [i * step, y(v)] as const);
  if (pts.length === 1) return `M0,${pts[0][1]}L${width},${pts[0][1]}`;
  let d = `M${fmt(pts[0][0])},${fmt(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    d += i === 1 ? `L${fmt(mx)},${fmt(my)}` : `Q${fmt(x0)},${fmt(y0)} ${fmt(mx)},${fmt(my)}`;
  }
  const [lx, ly] = pts[pts.length - 1];
  return `${d}L${fmt(lx)},${fmt(ly)}`;
}

/** A line path closed down to the bottom edge, for a filled area under the line. */
export function areaPath(line: string, width: number, height: number): string {
  return line ? `${line}L${width},${height}L0,${height}Z` : "";
}

/** Rounds a coordinate to two decimals for shorter paths. */
function fmt(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** A colour from `color_thresholds` (each colour applies from its value upward); below the lowest, the lowest colour. */
export function thresholdColor(thresholds: { value: number; color: string }[] | undefined, value: number): string | undefined {
  if (!thresholds?.length || !Number.isFinite(value)) return undefined;
  const sorted = [...thresholds].filter((t) => typeof t.value === "number" && t.color).sort((a, b) => a.value - b.value);
  let color = sorted[0]?.color;
  for (const t of sorted) if (value >= t.value) color = t.color;
  return color;
}
