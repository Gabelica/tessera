// The chip element `tessera-chip` shared by the chips card, the badge and the heading card's buttons.
import { css, html, nothing, type PropertyValues } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { hasAction } from "./actions";
import { TesseraElement } from "./base";
import { checkCondition, checkConditions, conditionEntities } from "./conditions";
import { computeCssColor, isActive, isUnavailable, stateColor } from "./colors";
import { isEntityId, stateContent } from "./entity";
import { gestures } from "./gestures";
import { partStyles, type PartDefinition } from "./style";
import type { ActionConfig, BaseCardConfig, Condition, HomeAssistant } from "./types";
import { isTemplate } from "./templates";

/** The three kinds of chip. */
export type ChipType = "entity" | "template" | "button";

/** A colour that applies while its conditions hold (`color_conditions`). */
export interface ColorCondition {
  color: string;
  conditions: Condition[];
}

/** One chip, as written in `chips:`, a badge, or a heading card's `buttons:`. */
export interface ChipConfig extends Omit<BaseCardConfig, "type"> {
  type?: ChipType;
  /** Text of a `template` chip (templates allowed). */
  content?: string;
  /** `button` chips: an entity whose numeric state is the count, or a template. Hidden at 0. */
  count?: string;
  shape?: "pill" | "square";
  /** Draw the chip's surface (default) or only its icon and text, as on sub-buttons. */
  show_background?: boolean;
  color_conditions?: ColorCondition[];
}

/** Style parts of a chip. Card styles address them by these names. */
export const CHIP_PARTS: readonly PartDefinition[] = [
  {
    name: "chip",
    selector: ".chip",
    label: "Chip",
    fallback: {
      background_color: "var(--ha-card-background, var(--card-background-color))",
      blur: "var(--ha-card-backdrop-filter, none)",
      border_radius: "var(--ha-badge-border-radius, 18px)",
      border_width: "var(--ha-card-border-width, 1px)",
      border_color: "var(--ha-card-border-color, var(--divider-color))",
      box_shadow: "none",
      color: "var(--primary-text-color)",
    },
  },
  {
    name: "chip_active",
    selector: ".chip.active",
    label: "Chip when active",
    fallback: {
      background_color: "var(--tsr-entity-color)",
      background_opacity: "var(--tessera-tint-strength, 17%)",
      border_color: "color-mix(in srgb, var(--tsr-entity-color) 35%, transparent)",
    },
  },
  { name: "icon", selector: ".icon", label: "Icon", fallback: { color: "var(--tsr-entity-color)", icon_size: "var(--ha-badge-icon-size, 18px)" } },
  { name: "text", selector: ".text", label: "Text", fallback: { font_size: "var(--ha-badge-font-size, 12px)", font_weight: "var(--ha-font-weight-medium, 500)" } },
  {
    name: "count",
    selector: ".count",
    label: "Count dot",
    fallback: { background_color: "var(--error-color)", color: "var(--text-primary-color, #fff)", font_size: "10px" },
  },
];

const CHIP_TYPES: ChipType[] = ["entity", "template", "button"];

/** The chip type: written, or worked out from the config. */
export function chipType(chip: ChipConfig): ChipType {
  if (chip.type && CHIP_TYPES.includes(chip.type)) return chip.type;
  if (chip.content !== undefined) return "template";
  if (chip.entity) return "entity";
  return "button";
}

/** Entity IDs a chip's display depends on. */
export function chipEntities(chip: ChipConfig): string[] {
  const ids: string[] = [];
  if (chip.entity) ids.push(chip.entity);
  if (isEntityId(chip.count)) ids.push(chip.count);
  ids.push(...conditionEntities(chip.visibility));
  for (const c of chip.color_conditions ?? []) ids.push(...conditionEntities(c.conditions));
  return ids;
}

/** Whether a chip is visible under its `visibility` conditions. */
export function chipVisible(hass: HomeAssistant | undefined, chip: ChipConfig): boolean {
  return !hass || checkConditions(hass, chip.visibility);
}

const DEFAULT_ACTION: Record<ChipType, ActionConfig> = {
  entity: { action: "more-info" },
  template: { action: "none" },
  button: { action: "more-info" },
};

/**
 * One chip: an entity (icon and state), a text (template allowed) or an icon button with a count dot.
 * Drawn to match HA's own badges, so chips and HA badges sit well next to each other.
 */
export class TesseraChip extends TesseraElement<ChipConfig & { type: string }> {
  /** The chip's config, set by the card that holds it. */
  set chip(value: ChipConfig) {
    this.setConfig({ ...value, type: chipType(value) });
  }

  static override styles = [
    css`
      :host {
        display: inline-flex;
        min-width: 0;
        --tsr-entity-color: var(--state-icon-color);
      }
      .chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: var(--ha-badge-size, 36px);
        min-width: var(--ha-badge-size, 36px);
        box-sizing: border-box;
        padding: 0 12px;
        position: relative;
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        outline: none;
        transition:
          background-color var(--ha-animation-duration-fast, 150ms) ease,
          border-color var(--ha-animation-duration-fast, 150ms) ease;
      }
      .chip.square {
        padding: 0;
        justify-content: center;
        width: var(--ha-badge-size, 36px);
      }
      .chip.plain:not(.active) {
        background: transparent;
        border-color: transparent;
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
      }
      .chip.static {
        cursor: default;
      }
      .chip:focus-visible {
        box-shadow: 0 0 0 2px var(--primary-color);
      }
      .chip.unavailable {
        opacity: 0.5;
      }
      .text {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 1;
      }
      .name {
        color: var(--secondary-text-color);
      }
      .count {
        position: absolute;
        top: -4px;
        right: -4px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        box-sizing: border-box;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        font-weight: 600;
      }
      @media (prefers-reduced-motion: reduce) {
        .chip {
          transition: none;
        }
      }
    `,
    partStyles("chip", CHIP_PARTS),
  ];

  protected override watchedEntities(): string[] {
    return this.config ? chipEntities(this.config) : [];
  }

  protected override cardActions() {
    const c = this.config!;
    const type = chipType(c);
    return {
      entity: c.entity,
      tap_action: c.tap_action ?? (c.entity ? DEFAULT_ACTION[type] : undefined),
      hold_action: c.hold_action,
      double_tap_action: c.double_tap_action,
    };
  }

  /** The first `color_conditions` entry whose conditions all hold. */
  private matchedColor(): ColorCondition | undefined {
    const hass = this.hass;
    if (!hass) return undefined;
    return this.config!.color_conditions?.find((entry) => entry.conditions?.every((cond) => checkCondition(hass, cond)));
  }

  /** The chip's colour: the first matching `color_conditions` entry, then `color`, then the state colour. */
  private color(): string | undefined {
    const c = this.config!;
    const matched = this.matchedColor();
    if (matched) return computeCssColor(matched.color);
    if (c.color) {
      const color = this.text(c.color);
      if (color) return computeCssColor(color);
    }
    const entity = this.stateObj();
    return entity ? stateColor(entity) : undefined;
  }

  /** The number for the count dot: the count entity's state or the rendered template, 0 when not a number. */
  private count(): number {
    const source = this.config!.count;
    if (!source) return 0;
    const raw = isTemplate(source) ? this.text(source) : this.hass?.states[source]?.state;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const color = this.color();
    if (color) this.style.setProperty("--tsr-entity-color", color);
    else this.style.removeProperty("--tsr-entity-color");
  }

  protected override render() {
    const c = this.config!;
    const type = chipType(c);
    const entity = this.stateObj();
    const actions = this.cardActions();
    const interactive = hasAction(actions.tap_action) || hasAction(actions.hold_action) || hasAction(actions.double_tap_action);
    const active = (!!entity && isActive(entity)) || this.matchedColor() !== undefined;
    const shape = c.shape ?? (type === "button" ? "square" : "pill");

    const iconText = c.icon ? this.text(c.icon) : undefined;
    const showIcon = c.show_icon !== false && (type !== "template" || !!iconText);
    const name = c.name !== undefined ? this.text(c.name) : "";
    const showName = c.show_name === true && name !== "";
    let state = "";
    if (type === "entity" && entity && c.show_state !== false && this.hass) state = stateContent(this.hass, entity, c.state_content);
    if (type === "template") state = this.text(c.content);
    const count = type === "button" ? this.count() : 0;
    const label = [name || (entity?.attributes.friendly_name ?? ""), state].filter(Boolean).join(": ");

    return html`${this.renderUserStyles()}
      <div
        class="chip ${shape} ${c.show_background === false ? "plain" : ""} ${active ? "active" : ""} ${interactive ? "" : "static"} ${entity && isUnavailable(entity) ? "unavailable" : ""}"
        role=${interactive ? "button" : "group"}
        tabindex=${ifDefined(interactive ? "0" : undefined)}
        aria-label=${label || nothing}
        title=${ifDefined(shape === "square" && label ? label : undefined)}
        data-state=${ifDefined(entity?.state)}
        ${gestures({ onAction: (kind) => this.act(this.cardActions(), kind), hasDoubleTap: () => TesseraElement.hasDoubleTap(this.cardActions()) })}
      >
        ${showIcon
          ? entity && !iconText
            ? html`<ha-state-icon class="icon" .hass=${this.hass} .stateObj=${entity}></ha-state-icon>`
            : html`<ha-icon class="icon" .icon=${iconText ?? "mdi:circle-small"}></ha-icon>`
          : nothing}
        ${showName && shape !== "square" ? html`<span class="text name">${name}</span>` : nothing}
        ${state && shape !== "square" ? html`<span class="text">${state}</span>` : nothing}
        ${count > 0 ? html`<span class="count">${count > 99 ? "99+" : count}</span>` : nothing}
      </div>`;
  }
}
