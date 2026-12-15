// HA card conditions (state, numeric_state, screen, user, and, or, not) evaluated in the card.
import type { Condition, HomeAssistant } from "./types";

const asList = (v: string | string[] | undefined): string[] | undefined => (v === undefined ? undefined : Array.isArray(v) ? v : [v]);

/**
 * Whether one HA card condition holds, with the same meaning as HA's `visibility:` conditions.
 * A missing entity makes state conditions false. `screen` uses the browser's media query.
 */
export function checkCondition(hass: HomeAssistant, condition: Condition): boolean {
  switch (condition.condition) {
    case "state": {
      const state = hass.states[condition.entity]?.state;
      if (state === undefined) return false;
      const is = asList(condition.state);
      const not = asList(condition.state_not);
      if (is && !is.includes(state)) return false;
      if (not && not.includes(state)) return false;
      return true;
    }
    case "numeric_state": {
      const value = Number(hass.states[condition.entity]?.state);
      if (!Number.isFinite(value)) return false;
      if (condition.above !== undefined && !(value > condition.above)) return false;
      if (condition.below !== undefined && !(value < condition.below)) return false;
      return true;
    }
    case "screen":
      return typeof matchMedia === "function" ? matchMedia(condition.media_query).matches : false;
    case "user":
      return !!hass.user && condition.users.includes(hass.user.id);
    case "and":
      return condition.conditions.every((c) => checkCondition(hass, c));
    case "or":
      return condition.conditions.some((c) => checkCondition(hass, c));
    case "not":
      return !condition.conditions.some((c) => checkCondition(hass, c));
    default:
      return false;
  }
}

/** Whether every condition holds; an empty or missing list holds. */
export function checkConditions(hass: HomeAssistant, conditions: Condition[] | undefined): boolean {
  return !conditions || conditions.every((c) => checkCondition(hass, c));
}

/** Entity IDs the conditions depend on, so a card can re-render when they change. */
export function conditionEntities(conditions: Condition[] | undefined): string[] {
  if (!conditions) return [];
  return conditions.flatMap((c) => {
    if (c.condition === "state" || c.condition === "numeric_state") return [c.entity];
    if (c.condition === "and" || c.condition === "or" || c.condition === "not") return conditionEntities(c.conditions);
    return [];
  });
}
