// Progress values for buttons and tiles: one source (brightness, timer, state, attribute, template) as 0 to 100.
import type { HassEntity, HomeAssistant } from "./types";

/** Where a button's progress value comes from. */
export type ProgressSource = "none" | "brightness" | "timer" | "state" | "attribute" | "template";

/** The `progress:` option of buttons and tiles. */
export interface ProgressConfig {
  source?: ProgressSource;
  /** The entity the value comes from; defaults to the button's entity. */
  entity?: string;
  attribute?: string;
  /** For `template`: an HA template that returns a number. */
  template?: string;
  min?: number;
  max?: number;
  /** Empty instead of fill. */
  reverse?: boolean;
  style?: "bar" | "fill";
  position?: "bottom" | "top";
  height?: number;
  color?: string;
  show_value?: boolean;
}

/** A progress value ready to draw: `percent` 0 to 100, `text` for the state line. */
export interface ProgressValue {
  percent: number;
  text: string;
  /** True for a running timer, so the card redraws every second. */
  ticking: boolean;
}

/** Parses HA's duration text ("0:05:00", "1:02:03.5") into seconds. */
export function parseDuration(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const parts = value.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return undefined;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

/** Formats seconds as "m:ss" or "h:mm:ss". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Seconds left on a timer entity: from `finishes_at` while active, from `remaining` while paused. */
export function timerRemaining(timer: HassEntity, now = Date.now()): number {
  if (timer.state === "active" && timer.attributes.finishes_at) {
    return Math.max(0, (new Date(timer.attributes.finishes_at).getTime() - now) / 1000);
  }
  if (timer.state === "paused") return parseDuration(timer.attributes.remaining) ?? 0;
  return 0;
}

const clamp = (n: number) => Math.min(100, Math.max(0, n));

/**
 * The progress value of a button, or undefined when there is nothing to show (source none, entity missing,
 * light off, timer idle). `renderTemplate` renders the `template` source.
 */
export function computeProgress(
  hass: HomeAssistant,
  config: ProgressConfig | undefined,
  buttonEntity: string | undefined,
  renderTemplate: (template: string) => string,
  now = Date.now(),
): ProgressValue | undefined {
  const source = config?.source ?? "none";
  if (source === "none") return undefined;
  const entity = hass.states[config?.entity ?? buttonEntity ?? ""];
  const scale = (value: number) => {
    const min = config?.min ?? 0;
    const max = config?.max ?? 100;
    const p = max === min ? 0 : clamp(((value - min) / (max - min)) * 100);
    return config?.reverse ? 100 - p : p;
  };
  switch (source) {
    case "brightness": {
      if (!entity || entity.state !== "on" || typeof entity.attributes.brightness !== "number") return undefined;
      const pct = Math.round(entity.attributes.brightness / 2.55);
      return { percent: config?.reverse ? 100 - pct : pct, text: `${pct} %`, ticking: false };
    }
    case "timer": {
      if (!entity || (entity.state !== "active" && entity.state !== "paused")) return undefined;
      const duration = parseDuration(entity.attributes.duration) ?? 0;
      const remaining = timerRemaining(entity, now);
      const left = duration ? clamp((remaining / duration) * 100) : 0;
      // A timer bar empties as time runs out; reverse makes it fill up instead.
      return { percent: config?.reverse ? 100 - left : left, text: formatDuration(remaining), ticking: entity.state === "active" };
    }
    case "state":
    case "attribute": {
      if (!entity) return undefined;
      const raw = source === "state" ? entity.state : entity.attributes[config?.attribute ?? ""];
      const n = Number(raw);
      if (!Number.isFinite(n)) return undefined;
      return { percent: scale(n), text: String(raw), ticking: false };
    }
    case "template": {
      if (!config?.template) return undefined;
      const rendered = renderTemplate(config.template).trim();
      const n = Number(rendered);
      if (rendered === "" || !Number.isFinite(n)) return undefined;
      return { percent: scale(n), text: String(n), ticking: false };
    }
    default:
      return undefined;
  }
}
