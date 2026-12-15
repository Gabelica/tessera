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

/** How values in one bucket are combined. */
export type AggregateFunc = "avg" | "min" | "max" | "first" | "last" | "sum" | "delta";

/** Combines a bucket's values; undefined for an empty bucket. */
export function aggregate(values: number[], func: AggregateFunc): number | undefined {
  if (!values.length) return undefined;
  switch (func) {
    case "min":
      return Math.min(...values);
    case "max":
      return Math.max(...values);
    case "first":
      return values[0];
    case "last":
      return values[values.length - 1];
    case "sum":
      return values.reduce((a, b) => a + b, 0);
    case "delta":
      return values[values.length - 1] - values[0];
    default:
      return values.reduce((a, b) => a + b, 0) / values.length;
  }
}

/**
 * Bucket edges from `start` to `end`: `interval` splits the time into `hours × pointsPerHour` equal buckets,
 * `hour` and `date` use whole local hours or days.
 */
export function bucketEdges(start: number, end: number, groupBy: "interval" | "hour" | "date", pointsPerHour: number): number[] {
  if (groupBy === "interval") {
    const count = Math.max(1, Math.round(((end - start) / 3_600_000) * pointsPerHour));
    return Array.from({ length: count + 1 }, (_, i) => start + ((end - start) * i) / count);
  }
  const d = new Date(start);
  if (groupBy === "hour") d.setMinutes(0, 0, 0);
  else d.setHours(0, 0, 0, 0);
  const edges = [d.getTime()];
  while (edges[edges.length - 1] < end) {
    if (groupBy === "hour") d.setHours(d.getHours() + 1);
    else d.setDate(d.getDate() + 1);
    edges.push(Math.min(d.getTime(), end));
  }
  return edges;
}

/**
 * Points combined per bucket (edges from `bucketEdges`). An empty bucket keeps the previous value for state-like
 * functions and is 0 for `sum` and `delta`; buckets before the first point take the value before the range, or
 * stay undefined when there is none.
 */
export function bucketBy(points: Point[], edges: number[], func: AggregateFunc): (number | undefined)[] {
  const groups: number[][] = Array.from({ length: Math.max(0, edges.length - 1) }, () => []);
  let before: number | undefined;
  let i = 0;
  for (const p of points) {
    if (p.t < edges[0]) {
      before = p.v;
      continue;
    }
    while (i < groups.length - 1 && p.t >= edges[i + 1]) i++;
    if (p.t <= edges[edges.length - 1]) groups[i].push(p.v);
  }
  const carry = func !== "sum" && func !== "delta";
  let last = before;
  return groups.map((g) => {
    const v = aggregate(g, func);
    if (v !== undefined) {
      last = g[g.length - 1];
      return v;
    }
    return carry ? last : 0;
  });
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

/** A path through x,y points: straight segments, or curves through the midpoints when `smooth`. */
export function pathThrough(points: [number, number][], smooth: boolean): string {
  if (!points.length) return "";
  let d = `M${fmt(points[0][0])},${fmt(points[0][1])}`;
  if (points.length === 1) return d;
  if (!smooth) {
    for (const [x, y] of points.slice(1)) d += `L${fmt(x)},${fmt(y)}`;
    return d;
  }
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    d += i === 1 ? `L${fmt(mx)},${fmt(my)}` : `Q${fmt(x0)},${fmt(y0)} ${fmt(mx)},${fmt(my)}`;
  }
  const [lx, ly] = points[points.length - 1];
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
