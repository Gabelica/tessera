// Slider values per domain: what a button in slider mode shows (0 to 100) and which action sets it.
import { domainOf } from "./colors";
import type { HassEntity } from "./types";

/** Domains a button can drive in slider mode. */
export const SLIDER_DOMAINS = ["light", "cover", "media_player", "fan", "number", "input_number"] as const;

/** Whether an entity can be driven by a slider. */
export function supportsSlider(entity: HassEntity | undefined): boolean {
  return !!entity && (SLIDER_DOMAINS as readonly string[]).includes(domainOf(entity.entity_id));
}

function numberRange(entity: HassEntity): { min: number; max: number } {
  const min = Number(entity.attributes.min ?? 0);
  const max = Number(entity.attributes.max ?? 100);
  return { min, max: max > min ? max : min + 1 };
}

/** The entity's current slider value, 0 to 100. */
export function sliderValue(entity: HassEntity): number {
  const a = entity.attributes;
  switch (domainOf(entity.entity_id)) {
    case "light":
      return entity.state === "on" ? Math.round((Number(a.brightness ?? 255) / 255) * 100) : 0;
    case "cover":
      return Number(a.current_position ?? (entity.state === "open" ? 100 : 0));
    case "media_player":
      return Math.round(Number(a.volume_level ?? 0) * 100);
    case "fan":
      return entity.state === "on" ? Number(a.percentage ?? 100) : 0;
    case "number":
    case "input_number": {
      const { min, max } = numberRange(entity);
      return Math.round(((Number(entity.state) - min) / (max - min)) * 100);
    }
    default:
      return 0;
  }
}

/** The action call that sets the entity to `percent` (0 to 100). */
export function sliderCall(entity: HassEntity, percent: number): { domain: string; service: string; data: Record<string, unknown> } {
  const p = Math.min(100, Math.max(0, Math.round(percent)));
  const id = { entity_id: entity.entity_id };
  const domain = domainOf(entity.entity_id);
  switch (domain) {
    case "light":
      return p === 0 ? { domain, service: "turn_off", data: id } : { domain, service: "turn_on", data: { ...id, brightness_pct: p } };
    case "cover":
      return { domain, service: "set_cover_position", data: { ...id, position: p } };
    case "media_player":
      return { domain, service: "volume_set", data: { ...id, volume_level: p / 100 } };
    case "fan":
      return p === 0 ? { domain, service: "turn_off", data: id } : { domain, service: "set_percentage", data: { ...id, percentage: p } };
    default: {
      const { min, max } = numberRange(entity);
      const step = Number(entity.attributes.step ?? 1) || 1;
      const raw = min + ((max - min) * p) / 100;
      const value = Math.min(max, Math.max(min, Math.round((raw - min) / step) * step + min));
      return { domain, service: "set_value", data: { ...id, value: Number(value.toFixed(6)) } };
    }
  }
}
