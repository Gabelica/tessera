// Number values per domain for the number list: value, range, step, unit, and the action that sets a value.
import { domainOf } from "./colors";
import type { HassEntity } from "./types";

/** Which setpoint of a climate entity a row drives. */
export type Setpoint = "temperature" | "target_temp_low" | "target_temp_high";

/** A number an entity exposes, with its range and how to set it. */
export interface NumberInfo {
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  /** The action call that sets `value`. */
  call: (value: number) => { domain: string; service: string; data: Record<string, unknown> };
}

/** Domains the number list can drive. */
export const NUMBER_DOMAINS = ["input_number", "number", "light", "cover", "media_player", "fan", "climate"] as const;

/** The number an entity exposes, or undefined for a domain without one. `setpoint` picks a climate setpoint. */
export function numberInfo(entity: HassEntity, setpoint: Setpoint = "temperature", temperatureUnit = "°C"): NumberInfo | undefined {
  const a = entity.attributes;
  const id = { entity_id: entity.entity_id };
  const domain = domainOf(entity.entity_id);
  const percent = (value: number, call: NumberInfo["call"], step = 1): NumberInfo => ({ value, min: 0, max: 100, step, unit: "%", call });
  switch (domain) {
    case "input_number":
    case "number": {
      const min = Number(a.min ?? 0);
      const max = Number(a.max ?? 100);
      return {
        value: Number(entity.state),
        min,
        max: max > min ? max : min + 1,
        step: Number(a.step ?? 1) || 1,
        unit: a.unit_of_measurement ?? "",
        call: (value) => ({ domain, service: "set_value", data: { ...id, value } }),
      };
    }
    case "light":
      return percent(entity.state === "on" ? Math.round((Number(a.brightness ?? 255) / 255) * 100) : 0, (v) =>
        v <= 0 ? { domain, service: "turn_off", data: id } : { domain, service: "turn_on", data: { ...id, brightness_pct: v } },
      );
    case "cover":
      return percent(Number(a.current_position ?? (entity.state === "open" ? 100 : 0)), (v) => ({ domain, service: "set_cover_position", data: { ...id, position: v } }));
    case "media_player":
      return percent(Math.round(Number(a.volume_level ?? 0) * 100), (v) => ({ domain, service: "volume_set", data: { ...id, volume_level: v / 100 } }));
    case "fan":
      return percent(
        entity.state === "on" ? Number(a.percentage ?? 100) : 0,
        (v) => (v <= 0 ? { domain, service: "turn_off", data: id } : { domain, service: "set_percentage", data: { ...id, percentage: v } }),
        Number(a.percentage_step ?? 1) || 1,
      );
    case "climate": {
      const value = a[setpoint];
      if (typeof value !== "number") return undefined;
      return {
        value,
        min: Number(a.min_temp ?? 7),
        max: Number(a.max_temp ?? 35),
        step: Number(a.target_temp_step ?? (temperatureUnit.includes("F") ? 1 : 0.5)),
        unit: temperatureUnit,
        call: (v) => {
          if (setpoint === "temperature") return { domain, service: "set_temperature", data: { ...id, temperature: v } };
          return {
            domain,
            service: "set_temperature",
            data: { ...id, target_temp_low: setpoint === "target_temp_low" ? v : a.target_temp_low, target_temp_high: setpoint === "target_temp_high" ? v : a.target_temp_high },
          };
        },
      };
    }
    default:
      return undefined;
  }
}

/** Rounds a value to the step grid inside the range. */
export function snap(value: number, min: number, max: number, step: number): number {
  const snapped = Math.round((value - min) / step) * step + min;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(6));
}

/** How many decimals a step needs (0.5 → 1, 0.25 → 2, 1 → 0). */
export function stepDecimals(step: number): number {
  const text = String(step);
  const dot = text.indexOf(".");
  return dot < 0 ? 0 : Math.min(4, text.length - dot - 1);
}
