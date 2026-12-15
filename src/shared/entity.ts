// Entity helpers: names, formatted states and attributes, relative times, `state_content`.
import type { HassEntity, HomeAssistant } from "./types";

const ENTITY_ID = /^[a-z_]+\.[a-z0-9_]+$/;

/** Whether a string is an entity ID (and not a template or a number). */
export function isEntityId(value: unknown): value is string {
  return typeof value === "string" && ENTITY_ID.test(value);
}

/** The entity's display name: HA's friendly name, else the object ID. */
export function entityName(entity: HassEntity | undefined): string {
  if (!entity) return "";
  return entity.attributes.friendly_name ?? entity.entity_id.split(".")[1]?.replace(/_/g, " ") ?? entity.entity_id;
}

/** The state as HA would show it, in the user's language, with unit. */
export function formatState(hass: HomeAssistant, entity: HassEntity): string {
  if (hass.formatEntityState) return hass.formatEntityState(entity);
  const unit = entity.attributes.unit_of_measurement;
  return unit ? `${entity.state} ${unit}` : entity.state;
}

/** One attribute as HA would show it, in the user's language. */
export function formatAttribute(hass: HomeAssistant, entity: HassEntity, attribute: string): string {
  const value = entity.attributes[attribute];
  if (value === undefined || value === null) return "";
  if (hass.formatEntityAttributeValue) return hass.formatEntityAttributeValue(entity, attribute);
  return String(value);
}

/** Relative time like HA shows it ("5 minutes ago"), in the user's language. */
export function relativeTime(hass: HomeAssistant, iso: string): string {
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(hass.locale?.language ?? hass.language, { numeric: "auto" });
  const abs = Math.abs(seconds);
  if (abs < 60) return rtf.format(seconds, "second");
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), "hour");
  return rtf.format(Math.round(seconds / 86400), "day");
}

/**
 * The state line for `state_content`, as on HA's tile card: `state`, `last_changed`, `last_updated`, or an
 * attribute name; a list joins its parts with " · ".
 */
export function stateContent(hass: HomeAssistant, entity: HassEntity, content: string | string[] | undefined): string {
  const parts = content === undefined ? ["state"] : Array.isArray(content) ? content : [content];
  return parts
    .map((part) => {
      if (part === "state") return formatState(hass, entity);
      if (part === "last_changed") return relativeTime(hass, entity.last_changed);
      if (part === "last_updated") return relativeTime(hass, entity.last_updated);
      return formatAttribute(hass, entity, part);
    })
    .filter((s) => s !== "")
    .join(" · ");
}
