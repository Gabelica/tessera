// Colours: HA colour names, the HA state colour chain, active states per domain, opacity.
import type { HassEntity } from "./types";

/** HA's named colours. A name maps to HA's own variable, so the theme decides the actual colour. */
export const NAMED_COLORS = [
  "primary", "accent", "red", "pink", "purple", "deep-purple", "indigo", "blue", "light-blue", "cyan", "teal",
  "green", "light-green", "lime", "yellow", "amber", "orange", "deep-orange", "brown", "light-grey", "grey",
  "dark-grey", "blue-grey", "black", "white", "disabled",
] as const;

/** Turns a colour option into a CSS value: a HA colour name becomes its variable, anything else passes through. */
export function computeCssColor(color: string): string {
  const name = color.trim();
  if ((NAMED_COLORS as readonly string[]).includes(name)) return `var(--${name}-color)`;
  return name;
}

/** Domains whose entities count as active in states other than "on". */
const ACTIVE_STATES: Record<string, string[]> = {
  climate: ["heat", "cool", "heat_cool", "auto", "dry", "fan_only"],
  cover: ["open", "opening", "closing"],
  lock: ["unlocked", "unlocking", "open", "opening", "jammed"],
  media_player: ["playing", "paused", "buffering", "on"],
  vacuum: ["cleaning", "returning"],
  valve: ["open", "opening", "closing"],
  alarm_control_panel: ["armed_away", "armed_home", "armed_night", "armed_vacation", "armed_custom_bypass", "triggered"],
  person: ["home"],
  device_tracker: ["home"],
};

const UNAVAILABLE = ["unavailable", "unknown"];

/** The domain part of an entity ID. */
export function domainOf(entityId: string): string {
  return entityId.split(".")[0];
}

/** Whether HA would draw this entity as active (lit icon colour). */
export function isActive(entity: HassEntity): boolean {
  if (UNAVAILABLE.includes(entity.state)) return false;
  const states = ACTIVE_STATES[domainOf(entity.entity_id)];
  if (states) return states.includes(entity.state);
  return entity.state === "on";
}

/** Whether the entity is unavailable or unknown. */
export function isUnavailable(entity: HassEntity): boolean {
  return UNAVAILABLE.includes(entity.state);
}

/** Lowercases a state and turns runs of other characters into "_", as HA does for state colour variable names. */
function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

/**
 * The entity's colour as a CSS value, following HA's state colour lookup:
 * `state-{domain}-{device_class}-{state}-color`, `state-{domain}-{state}-color`,
 * `state-{domain}-(active|inactive)-color`, `state-(active|inactive)-color`.
 * A light that is on and reports `rgb_color` uses that colour first.
 */
export function stateColor(entity: HassEntity): string {
  if (isUnavailable(entity)) return "var(--state-unavailable-color)";
  const domain = domainOf(entity.entity_id);
  const active = isActive(entity);
  const rgb = entity.attributes.rgb_color;
  if (domain === "light" && active && Array.isArray(rgb) && rgb.length === 3) return `rgb(${rgb.join(", ")})`;
  const state = slug(entity.state);
  const kind = active ? "active" : "inactive";
  const chain: string[] = [];
  const deviceClass = entity.attributes.device_class;
  if (deviceClass) chain.push(`--state-${domain}-${slug(String(deviceClass))}-${state}-color`);
  chain.push(`--state-${domain}-${state}-color`, `--state-${domain}-${kind}-color`, `--state-${kind}-color`);
  return chain.reduceRight((inner, name) => `var(${name}, ${inner})`, active ? "var(--primary-color)" : "var(--state-icon-color)");
}

/** A colour with transparency, as a CSS `color-mix()`. `percent` is how much of the colour remains (0 to 100). */
export function withOpacity(color: string, percent: number | string): string {
  return `color-mix(in srgb, ${color} ${typeof percent === "number" ? `${percent}%` : percent}, transparent)`;
}
