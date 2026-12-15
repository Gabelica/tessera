// Recorder data for cards: an entity's numeric history and today's minimum and maximum from long-term statistics.
import type { HomeAssistant } from "./types";

/** One numeric value at a time (ms since epoch). */
export interface Point {
  t: number;
  v: number;
}

/** The lowest and highest value in a period. */
export interface MinMax {
  min: number;
  max: number;
}

/** History rows as `history/history_during_period` sends them with `minimal_response`. */
type HistoryRows = Record<string, { s: string; lu: number }[]>;

/** Statistics rows as `recorder/statistics_during_period` sends them. */
type StatisticRows = Record<string, { start: number; min?: number | null; max?: number | null }[]>;

/** The numeric states of an entity over the last `hours`, oldest first. Non-numeric states are left out. */
export async function fetchHistory(hass: HomeAssistant, entityId: string, hours: number): Promise<Point[]> {
  const rows = await hass.callWS<HistoryRows>({
    type: "history/history_during_period",
    start_time: new Date(Date.now() - hours * 3_600_000).toISOString(),
    entity_ids: [entityId],
    minimal_response: true,
    no_attributes: true,
    significant_changes_only: false,
  });
  return (rows?.[entityId] ?? []).map((r) => ({ t: r.lu * 1000, v: Number(r.s) })).filter(isValid);
}

/** Whether a point has a numeric value and time. */
function isValid(p: Point): boolean {
  return Number.isFinite(p.v) && Number.isFinite(p.t);
}

/** Midnight today in the browser's time zone. */
export function startOfToday(now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Today's minimum and maximum from HA's 5-minute statistics, or undefined when the entity has none (no
 * `state_class`). The current state is not included; the caller adds it.
 */
export async function fetchTodayMinMax(hass: HomeAssistant, entityId: string): Promise<MinMax | undefined> {
  const rows = await hass.callWS<StatisticRows>({
    type: "recorder/statistics_during_period",
    start_time: startOfToday().toISOString(),
    statistic_ids: [entityId],
    period: "5minute",
    types: ["min", "max"],
  });
  let min = Infinity;
  let max = -Infinity;
  for (const r of rows?.[entityId] ?? []) {
    if (typeof r.min === "number") min = Math.min(min, r.min);
    if (typeof r.max === "number") max = Math.max(max, r.max);
  }
  return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : undefined;
}

/** The value at a time: the last point at or before it, else the oldest point. */
export function valueAt(points: Point[], t: number): number | undefined {
  let value = points[0]?.v;
  for (const p of points) {
    if (p.t > t) break;
    value = p.v;
  }
  return value;
}

/** Trend direction from the value `hours` ago to now; changes smaller than `threshold` count as flat. */
export function trendDirection(points: Point[], current: number, hours: number, threshold: number, now = Date.now()): "up" | "down" | "flat" | undefined {
  const before = valueAt(points, now - hours * 3_600_000);
  if (before === undefined || !Number.isFinite(current)) return undefined;
  const change = current - before;
  if (Math.abs(change) < threshold || change === 0) return "flat";
  return change > 0 ? "up" : "down";
}
