// The segmented selector element `tessera-segmented`: labelled choices on a track, from an entity's options or a manual list.
import { css, html, nothing, type PropertyValues } from "lit";
import { state } from "lit/decorators.js";
import { fireEvent, runAction } from "./actions";
import { TesseraElement } from "./base";
import { domainOf, isUnavailable } from "./colors";
import { checkConditions, conditionEntities } from "./conditions";
import { partStyles, type PartDefinition } from "./style";
import { isTemplate } from "./templates";
import type { ActionConfig, Condition, HassEntity, HomeAssistant, PartStyle } from "./types";

/** One manual choice. */
export interface SegmentOption {
  /** The entity's option this choice selects (and is active for). */
  value?: string;
  label?: string;
  icon?: string;
  /** Marks the choice active: HA conditions, or a template that renders `true`, `on` or `1`. */
  active?: Condition[] | string;
  tap_action?: ActionConfig;
}

/** Config of the segmented selector, as its own card and as `selector:` in the number list. */
export interface SegmentedConfig {
  entity?: string;
  /** For climate: `hvac_mode` (default), `fan_mode`, `preset_mode` or `swing_mode`. */
  attribute?: string;
  options?: SegmentOption[];
  exclude?: string[];
  order?: string[];
  labels?: Record<string, string>;
  title?: string;
  show_icon?: boolean;
  show_label?: boolean;
  layout?: "fit" | "fill";
  haptics?: boolean;
  style?: Record<string, PartStyle>;
  styles?: string;
  strings?: Record<string, string>;
}

/** Where an entity's choices come from and which action sets one. */
export interface ChoiceSource {
  list: string[];
  current: string | undefined;
  /** The attribute whose value names are translated, or undefined for the state itself. */
  attribute?: string;
  call: (value: string) => { domain: string; service: string; data: Record<string, unknown> };
}

/** The choices of an entity, by domain; undefined for a domain without a list. */
export function choiceSource(entity: HassEntity, attribute?: string): ChoiceSource | undefined {
  const a = entity.attributes;
  const id = entity.entity_id;
  const domain = domainOf(id);
  const call = (service: string, key: string, d = domain) => (value: string) => ({ domain: d, service, data: { entity_id: id, [key]: value } });
  switch (domain) {
    case "select":
    case "input_select":
      return { list: a.options ?? [], current: entity.state, call: call("select_option", "option") };
    case "vacuum":
      return { list: a.fan_speed_list ?? [], current: a.fan_speed, attribute: "fan_speed", call: call("set_fan_speed", "fan_speed") };
    case "climate": {
      const attr = attribute ?? "hvac_mode";
      if (attr === "hvac_mode") return { list: a.hvac_modes ?? [], current: entity.state, call: call("set_hvac_mode", "hvac_mode") };
      const lists: Record<string, string> = { fan_mode: "fan_modes", preset_mode: "preset_modes", swing_mode: "swing_modes", swing_horizontal_mode: "swing_horizontal_modes" };
      if (!lists[attr]) return undefined;
      return { list: a[lists[attr]] ?? [], current: a[attr], attribute: attr, call: call(`set_${attr}`, attr) };
    }
    case "media_player":
      return { list: a.source_list ?? [], current: a.source, attribute: "source", call: call("select_source", "source") };
    case "fan":
      return { list: a.preset_modes ?? [], current: a.preset_mode, attribute: "preset_mode", call: call("set_preset_mode", "preset_mode") };
    case "water_heater":
      return { list: a.operation_list ?? [], current: a.operation_mode, attribute: "operation_mode", call: call("set_operation_mode", "operation_mode") };
    case "humidifier":
      return { list: a.available_modes ?? [], current: a.mode, attribute: "mode", call: call("set_mode", "mode") };
    default:
      return undefined;
  }
}

/** One choice as drawn. */
interface Choice {
  key: string;
  label: string;
  icon?: string;
  active: boolean;
  run: () => void;
}

/** Style parts of the segmented selector; prefixed so they do not clash with the parts of cards that hold it. */
export const SEGMENT_PARTS: readonly PartDefinition[] = [
  {
    name: "segment_track",
    selector: ".track",
    label: "Selector track",
    fallback: {
      background_color: "var(--ha-color-fill-neutral-quiet-resting, var(--secondary-background-color))",
      border_width: "1px",
      border_color: "var(--divider-color)",
      border_radius: "var(--ha-border-radius-pill, 999px)",
    },
  },
  {
    name: "segment",
    selector: ".option",
    label: "Selector choice",
    fallback: {
      color: "var(--secondary-text-color)",
      font_size: "var(--ha-font-size-m, 14px)",
      font_weight: "700",
      border_radius: "var(--ha-border-radius-pill, 999px)",
      icon_size: "18px",
    },
  },
  {
    name: "segment_active",
    selector: ".option.active",
    label: "Selector choice when active",
    fallback: { background_color: "var(--primary-color)", color: "var(--text-primary-color, #fff)" },
  },
  {
    name: "segment_title",
    selector: ".title",
    label: "Selector title",
    fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-s, 13px)", font_weight: "700" },
  },
];

/** Entities a segmented config depends on (its entity and those in `active` conditions). */
export function segmentedEntities(config: SegmentedConfig | undefined): string[] {
  if (!config) return [];
  const ids = config.entity ? [config.entity] : [];
  for (const o of config.options ?? []) if (Array.isArray(o.active)) ids.push(...conditionEntities(o.active));
  return ids;
}

/** Whether a template result counts as true. */
function truthy(text: string): boolean {
  return ["true", "on", "1", "yes"].includes(text.trim().toLowerCase());
}

/**
 * Labelled choices on a track with the active one filled: an entity's options (select, vacuum fan speed, climate
 * modes, media source, fan, water heater and humidifier modes) or a manual list whose items have their own
 * `active` test and `tap_action`. The chosen pill moves at once and goes back if HA does not confirm it.
 */
export class TesseraSegmented extends TesseraElement<SegmentedConfig & { type: string }> {
  /** The selector's config, set by the card that holds it. */
  set segment(value: SegmentedConfig) {
    this.setConfig({ ...value, type: "segmented" });
  }

  /** The choice just tapped, shown as active until HA confirms it (at most 5 s). */
  @state() private pending?: string;
  private pendingTimer?: ReturnType<typeof setTimeout>;

  static override styles = [
    css`
      :host {
        display: block;
        min-width: 0;
      }
      .title {
        margin: 0 4px 6px;
      }
      .track {
        display: inline-flex;
        max-width: 100%;
        box-sizing: border-box;
        padding: 3px;
        gap: 2px;
        overflow-x: auto;
        scrollbar-width: none;
        position: relative;
        overscroll-behavior-x: contain;
      }
      :host([layout="fill"]) .track {
        display: flex;
        width: 100%;
      }
      :host([layout="fill"]) .option {
        flex: 1 1 0;
      }
      .option {
        font: inherit;
        border: none;
        background: none;
        cursor: pointer;
        min-height: 38px;
        padding: 0 14px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        white-space: nowrap;
        -webkit-tap-highlight-color: transparent;
        transition:
          background-color var(--ha-animation-duration-fast, 150ms) ease,
          color var(--ha-animation-duration-fast, 150ms) ease;
      }
      .option:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 1px;
      }
      .option:disabled {
        opacity: 0.45;
        cursor: default;
      }
      .option ha-icon {
        color: inherit;
      }
      @media (prefers-reduced-motion: reduce) {
        .option {
          transition: none;
        }
      }
    `,
    partStyles("segmented", SEGMENT_PARTS),
  ];

  protected override watchedEntities(): string[] {
    return segmentedEntities(this.config);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.setAttribute("layout", this.config?.layout ?? "fit");
    if (changed.has("hass") && this.pending !== undefined) {
      const entity = this.stateObj();
      const source = entity ? choiceSource(entity, this.config?.attribute) : undefined;
      if (source?.current === this.pending) this.pending = undefined;
    }
    this.revealActive();
  }

  private shownActive?: Element;
  private resizer?: ResizeObserver;

  override connectedCallback(): void {
    super.connectedCallback();
    // The track is often measured before the card around it has its width; centre again once it has.
    if (typeof ResizeObserver === "function") {
      this.resizer = new ResizeObserver(() => this.revealActive(true));
      this.resizer.observe(this);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.pendingTimer);
    this.resizer?.disconnect();
    this.resizer = undefined;
  }

  /** When the choices overflow the track, scrolls a newly active choice (or, on a resize, the active one) to its middle. */
  private revealActive(force = false): void {
    const track = this.renderRoot.querySelector(".track") as HTMLElement | null;
    const active = track?.querySelector(".option.active") as HTMLElement | null;
    if (!track || !active || (active === this.shownActive && !force)) return;
    this.shownActive = active;
    if (track.scrollWidth <= track.clientWidth) return;
    const target = active.offsetLeft - (track.clientWidth - active.offsetWidth) / 2;
    track.scrollLeft = Math.max(0, Math.min(target, track.scrollWidth - track.clientWidth));
  }

  /** Marks a choice as pending until HA confirms it. */
  private setPending(key: string): void {
    this.pending = key;
    clearTimeout(this.pendingTimer);
    this.pendingTimer = setTimeout(() => (this.pending = undefined), 5000);
  }

  /** The label of an entity value: `labels`, else HA's translation. */
  private valueLabel(hass: HomeAssistant, entity: HassEntity, source: ChoiceSource, value: string): string {
    const own = this.config?.labels?.[value];
    if (own !== undefined) return this.text(own);
    if (source.attribute && hass.formatEntityAttributeValue) return hass.formatEntityAttributeValue(entity, source.attribute, value);
    if (!source.attribute && hass.formatEntityState) return hass.formatEntityState(entity, value);
    return value;
  }

  /** The choices to draw: the manual list, or the entity's list after `order` and `exclude`. */
  private choices(): Choice[] {
    const c = this.config!;
    const hass = this.hass;
    if (!hass) return [];
    const entity = this.stateObj();
    const source = entity ? choiceSource(entity, c.attribute) : undefined;
    const current = this.pending ?? source?.current;
    const select = (value: string) => () => {
      if (!entity || !source || !this.hass) return;
      this.setPending(value);
      if (c.haptics !== false) fireEvent(window, "haptic", "light");
      const call = source.call(value);
      void this.hass.callService(call.domain, call.service, call.data);
    };
    if (c.options?.length) {
      return c.options.map((o, i) => {
        const key = o.value ?? `option-${i}`;
        let active: boolean;
        if (this.pending !== undefined) active = this.pending === key;
        else if (Array.isArray(o.active)) active = checkConditions(hass, o.active);
        else if (typeof o.active === "string") active = isTemplate(o.active) ? truthy(this.text(o.active)) : o.active === entity?.state;
        else active = o.value !== undefined && o.value === current;
        const label = o.label !== undefined ? this.text(o.label) : o.value !== undefined && entity && source ? this.valueLabel(hass, entity, source, o.value) : "";
        const run = o.tap_action
          ? () => {
              this.setPending(key);
              void runAction(this, hass, { entity: c.entity, tap_action: o.tap_action }, "tap", { haptics: c.haptics, renderMessage: (m) => this.text(m) });
              // A manual choice has no entity value to confirm it; its `active` test takes over again after HA updates.
              clearTimeout(this.pendingTimer);
              this.pendingTimer = setTimeout(() => (this.pending = undefined), 1500);
            }
          : o.value !== undefined
            ? select(o.value)
            : () => undefined;
        return { key, label, icon: o.icon, active, run };
      });
    }
    if (!entity || !source) return [];
    let list = [...source.list];
    if (c.order?.length) list = [...c.order.filter((v) => list.includes(v)), ...list.filter((v) => !c.order!.includes(v))];
    if (c.exclude?.length) list = list.filter((v) => !c.exclude!.includes(v));
    return list.map((value) => ({ key: value, label: this.valueLabel(hass, entity, source, value), active: value === current, run: select(value) }));
  }

  protected override render() {
    const c = this.config!;
    const entity = this.stateObj();
    const disabled = !!entity && isUnavailable(entity);
    const choices = this.choices();
    const title = this.text(c.title);
    const showLabel = c.show_label !== false;
    const showIcon = c.show_icon !== false;
    return html`${this.renderUserStyles()}
      ${title ? html`<div class="title">${title}</div>` : nothing}
      <div class="track" role="radiogroup" aria-label=${title || nothing}>
        ${choices.map(
          (ch) => html`<button
            class="option ${ch.active ? "active" : ""}"
            role="radio"
            aria-checked=${String(ch.active)}
            aria-label=${ch.label || ch.key}
            ?disabled=${disabled}
            @click=${ch.run}
          >
            ${showIcon && ch.icon ? html`<ha-icon .icon=${this.text(ch.icon)}></ha-icon>` : nothing}${showLabel || !ch.icon ? ch.label : nothing}
          </button>`,
        )}
      </div>`;
  }
}
