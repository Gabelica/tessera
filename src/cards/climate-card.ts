// The climate card `tessera-climate-card`: header, power row, target setpoint(s), HVAC modes, extra controls and room tiles.
import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { state } from "lit/decorators.js";
import { fireEvent } from "../shared/actions";
import { TesseraElement } from "../shared/base";
import { computeCssColor, isUnavailable } from "../shared/colors";
import { actionsSchema, configForm, styleSchema, type ConfigForm, type Schema } from "../shared/editor";
import { entityName, formatState, stateContent } from "../shared/entity";
import { gestures } from "../shared/gestures";
import { partStyles, type PartDefinition } from "../shared/style";
import type { BaseCardConfig, HassEntity } from "../shared/types";
import type { SensorCardConfig } from "./sensor-card";

/** The card's sections, in the order they are drawn. */
export type ClimateSection = "header" | "power_row" | "target" | "modes" | "extra_controls" | "sensors";

/** One HVAC mode in `modes.list`. */
export interface ClimateModeConfig {
  mode: string;
  name?: string;
  icon?: string;
  color?: string;
}

/** One extra control: fan, swing or preset mode, as a dropdown or buttons. */
export interface ExtraControlConfig {
  attribute: "fan_mode" | "swing_mode" | "preset_mode";
  style?: "dropdown" | "buttons";
  name?: string;
}

/** Config of `tessera-climate-card`. */
export interface ClimateCardConfig extends BaseCardConfig {
  preset?: "panel" | "compact";
  sections?: ClimateSection[];
  header?: { power_button?: boolean; show_state?: boolean };
  power_row?: { show_mode_dropdown?: boolean };
  target?: { style?: "well" | "pill"; step?: number; debounce?: number; unit?: string; dual?: boolean; show_current?: boolean };
  modes?: { style?: "buttons" | "dropdown" | "icons" | "hidden"; list?: (ClimateModeConfig | string)[] };
  extra_controls?: ExtraControlConfig[];
  hide_controls_when_off?: boolean;
  sensors?: Omit<SensorCardConfig, "type">[];
}

/** Defaults each preset fills in; the user's own options win. */
const PRESETS: Record<"panel" | "compact", Partial<ClimateCardConfig>> = {
  panel: {
    sections: ["header", "target", "modes", "extra_controls", "sensors"],
    header: { power_button: true },
    target: { style: "well" },
    modes: { style: "buttons" },
    hide_controls_when_off: false,
  },
  compact: {
    sections: ["power_row", "target", "extra_controls", "sensors"],
    power_row: { show_mode_dropdown: true },
    target: { style: "pill" },
    modes: { style: "dropdown" },
    hide_controls_when_off: true,
  },
};

const MODE_ICONS: Record<string, string> = {
  off: "mdi:power",
  heat: "mdi:fire",
  cool: "mdi:snowflake",
  heat_cool: "mdi:sun-snowflake-variant",
  auto: "mdi:thermostat-auto",
  dry: "mdi:water-percent",
  fan_only: "mdi:fan",
};

const EXTRA_SERVICES: Record<ExtraControlConfig["attribute"], { service: string; list: string }> = {
  fan_mode: { service: "set_fan_mode", list: "fan_modes" },
  swing_mode: { service: "set_swing_mode", list: "swing_modes" },
  preset_mode: { service: "set_preset_mode", list: "preset_modes" },
};

/** HA's climate feature bits for turning on and off. */
const TURN_ON = 128;
const TURN_OFF = 256;

const STRINGS = { decrease: "Decrease", increase: "Increase", power: "Turn on or off", low: "Low", high: "High", current: "Now {value}" };

/** Each mode button's own colour; not `--tsr-mode-color`, which is the `mode` part's colour option. */
const MODE_COLOR = "var(--tsr-hvac-mode-color, var(--primary-color))";
const STATE_COLOR = "var(--tsr-hvac-color, var(--primary-color))";

/** Style parts of the climate card. `sensor` styles the room tiles. */
export const CLIMATE_PARTS: readonly PartDefinition[] = [
  {
    name: "card",
    selector: "ha-card",
    label: "Card",
    fallback: {
      background_color: "var(--ha-card-background, var(--card-background-color))",
      blur: "var(--ha-card-backdrop-filter, none)",
      border_radius: "var(--ha-card-border-radius, 12px)",
      border_width: "var(--ha-card-border-width, 1px)",
      border_color: "var(--ha-card-border-color, var(--divider-color))",
      box_shadow: "var(--ha-card-box-shadow, none)",
    },
  },
  { name: "icon", selector: ".header .icon", label: "Header icon", fallback: { color: "var(--primary-color)", icon_size: "22px" } },
  {
    name: "name",
    selector: ".header .name",
    label: "Header name",
    fallback: { color: "var(--primary-text-color)", font_size: "var(--ha-font-size-l, 18px)", font_weight: "800" },
  },
  { name: "meta", selector: ".header .meta", label: "Header state", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-m, 14px)" } },
  {
    name: "power",
    selector: ".power",
    label: "Power button",
    fallback: { background_color: "var(--ha-color-fill-neutral-normal-resting, var(--secondary-background-color))", color: "var(--secondary-text-color)", icon_size: "22px" },
  },
  {
    name: "power_active",
    selector: ".power.on",
    label: "Power button when on",
    fallback: { background_color: "var(--primary-color)", color: "var(--text-primary-color, #fff)", box_shadow: "var(--tessera-glow, none)" },
  },
  {
    name: "power_row",
    selector: ".power-row",
    label: "Power row",
    fallback: {
      background_color: "var(--ha-color-fill-neutral-quiet-resting, var(--secondary-background-color))",
      border_radius: "var(--ha-border-radius-pill, 999px)",
      color: "var(--primary-text-color)",
      font_size: "var(--ha-font-size-l, 16px)",
    },
  },
  {
    name: "power_row_active",
    selector: ".power-row.on",
    label: "Power row when on",
    fallback: { background_color: STATE_COLOR, color: `color-mix(in srgb, ${STATE_COLOR} 22%, black)` },
  },
  {
    name: "target",
    selector: ".target",
    label: "Target well",
    fallback: { background_color: "var(--ha-color-fill-neutral-quiet-resting, rgba(0, 0, 0, 0.18))", border_radius: "20px" },
  },
  {
    name: "target_button",
    selector: ".step",
    label: "− and + buttons",
    fallback: {
      background_color: "var(--ha-color-fill-neutral-normal-resting, var(--secondary-background-color))",
      color: "var(--primary-text-color)",
      border_radius: "16px",
      icon_size: "26px",
    },
  },
  { name: "target_value", selector: ".value", label: "Target value", fallback: { color: "var(--primary-text-color)", font_size: "36px", font_weight: "800" } },
  {
    name: "mode",
    selector: ".mode",
    label: "Mode button",
    fallback: {
      background_color: "var(--ha-color-fill-neutral-quiet-resting, var(--secondary-background-color))",
      border_width: "var(--ha-card-border-width, 1px)",
      border_color: "var(--ha-card-border-color, var(--divider-color))",
      border_radius: "14px",
      color: "var(--primary-text-color)",
      font_size: "var(--ha-font-size-m, 14px)",
      font_weight: "700",
    },
  },
  {
    name: "mode_active",
    selector: ".mode.active",
    label: "Mode button when active",
    fallback: { background_color: MODE_COLOR, border_color: MODE_COLOR, color: `color-mix(in srgb, ${MODE_COLOR} 22%, black)` },
  },
  {
    name: "dropdown",
    selector: ".dropdown",
    label: "Dropdown",
    fallback: {
      background_color: "var(--tsr-on-fill-dropdown, var(--ha-color-fill-neutral-normal-resting, var(--secondary-background-color)))",
      color: "var(--tsr-on-fill-text, var(--primary-text-color))",
      border_radius: "var(--ha-border-radius-pill, 999px)",
      font_size: "var(--ha-font-size-m, 14px)",
    },
  },
];

/** The room tiles' look inside the card; the `sensor` part under `style:` overrides it. */
const SENSOR_PART_PROPS = ["background_color", "background_opacity", "blur", "border_radius", "border_color", "border_width", "box_shadow"] as const;
const SENSOR_DEFAULTS: Record<(typeof SENSOR_PART_PROPS)[number], string> = {
  background_color: "var(--ha-color-fill-neutral-quiet-resting, var(--secondary-background-color))",
  background_opacity: "100%",
  blur: "none",
  border_radius: "14px",
  border_color: "transparent",
  border_width: "0px",
  box_shadow: "none",
};

/** A mode entry with defaults. */
function modeEntry(m: ClimateModeConfig | string): ClimateModeConfig {
  return typeof m === "string" ? { mode: m } : m;
}

/** Merges a preset's defaults under the user's config, one level deep for the section objects. */
function withPreset(config: ClimateCardConfig): ClimateCardConfig {
  const preset = PRESETS[config.preset ?? "panel"] ?? PRESETS.panel;
  const out: ClimateCardConfig = { ...preset, ...config };
  for (const key of ["header", "power_row", "target", "modes"] as const) {
    const a = preset[key] as Record<string, unknown> | undefined;
    const b = config[key] as Record<string, unknown> | undefined;
    if (a || b) (out as unknown as Record<string, unknown>)[key] = { ...a, ...b };
  }
  return out;
}

/**
 * One climate entity as a panel: a header with a power button or a coloured power row, the target temperature
 * (one setpoint, or low and high for `heat_cool`) with − and +, the HVAC modes as buttons, icons or a dropdown,
 * optional fan, swing and preset controls, and room tiles drawn by the sensor card. Presets `panel` (the Dom look)
 * and `compact` (a power row and a pill) only fill in defaults.
 */
export class TesseraClimateCard extends TesseraElement<ClimateCardConfig> {
  protected static override readonly defaultStrings: Record<string, string> = STRINGS;

  /** Setpoints shown while + and − taps wait to be sent, or until HA confirms them. */
  @state() private pending?: { temperature?: number; low?: number; high?: number };
  /** The mode just chosen, shown until HA confirms it. */
  @state() private pendingMode?: string;
  private sendTimer?: ReturnType<typeof setTimeout>;
  private pendingTimer?: ReturnType<typeof setTimeout>;
  private modeTimer?: ReturnType<typeof setTimeout>;

  static override styles = [
    css`
      :host {
        display: block;
      }
      ha-card {
        display: grid;
        gap: 10px;
        padding: 12px;
        box-sizing: border-box;
        height: 100%;
      }
      ha-card.unavailable .controls {
        opacity: 0.45;
        pointer-events: none;
      }
      ha-card.off .dim {
        opacity: 0.35;
        pointer-events: none;
      }
      button {
        font: inherit;
        color: inherit;
        border: none;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      button:focus-visible,
      select:focus-visible,
      .power-row:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }

      /* header */
      .header {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 40px;
        margin: 0 2px;
      }
      .header .name {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        flex: 1 1 auto;
        cursor: pointer;
      }
      .power {
        flex: none;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        transition: background-color var(--ha-animation-duration-normal, 200ms) ease;
      }

      /* power row */
      .power-row {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 8px;
        min-height: 56px;
        box-sizing: border-box;
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        outline: none;
        transition: background-color var(--ha-animation-duration-normal, 200ms) ease;
      }
      /* On the coloured row, the dropdown takes the row's text colour and a tint of it. */
      .power-row.on {
        --tsr-on-fill-text: currentColor;
        --tsr-on-fill-dropdown: color-mix(in srgb, currentColor 14%, transparent);
      }
      .power-row .power-icon {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        flex: none;
        background: color-mix(in srgb, var(--primary-background-color, #000) 55%, transparent);
        color: var(--primary-text-color);
      }
      .power-row .row-state {
        flex: 1 1 auto;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* target */
      .target {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 6px;
      }
      .target.pill {
        border-radius: var(--ha-border-radius-pill, 999px);
      }
      .target.pill .step {
        border-radius: 50%;
        background: transparent;
      }
      .setpoint {
        flex: 1 1 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        min-width: 0;
      }
      .setpoint + .setpoint {
        border-left: 1px solid var(--divider-color);
        padding-left: 10px;
      }
      .step {
        flex: none;
        width: 48px;
        height: 48px;
        display: grid;
        place-items: center;
      }
      .step:disabled {
        opacity: 0.4;
        cursor: default;
      }
      .reading {
        text-align: center;
        min-width: 0;
        cursor: pointer;
      }
      .value {
        line-height: 1;
        letter-spacing: -0.03em;
        white-space: nowrap;
      }
      .value sup {
        font-size: 0.55em;
        font-weight: 700;
        vertical-align: top;
        margin-left: 2px;
        letter-spacing: 0;
      }
      .dual .value {
        font-size: 28px;
      }
      .label,
      .current {
        font-size: var(--ha-font-size-s, 13px);
        color: var(--secondary-text-color);
        margin-top: 4px;
      }

      /* modes */
      .modes {
        display: grid;
        grid-template-columns: repeat(var(--tsr-mode-count, 3), minmax(0, 1fr));
        gap: 8px;
      }
      .mode {
        min-height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 0 8px;
        --mdc-icon-size: 18px;
        transition:
          background-color var(--ha-animation-duration-normal, 200ms) ease,
          border-color var(--ha-animation-duration-normal, 200ms) ease;
      }
      .mode span {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .modes.icons .mode {
        min-height: 40px;
        --mdc-icon-size: 22px;
      }

      /* dropdowns */
      .dropdown {
        appearance: none;
        -webkit-appearance: none;
        font: inherit;
        border: none;
        padding: 8px 32px 8px 14px;
        min-height: 40px;
        cursor: pointer;
        max-width: 100%;
      }
      .select {
        position: relative;
        display: inline-flex;
        flex: none;
        max-width: 60%;
      }
      .select .chevron {
        position: absolute;
        right: 10px;
        top: 50%;
        transform: translateY(-50%);
        pointer-events: none;
        --mdc-icon-size: 18px;
        color: var(--tsr-dropdown-color, var(--tsr-on-fill-text, var(--primary-text-color)));
      }
      .dropdown option {
        color: initial;
      }
      .extra {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        color: var(--secondary-text-color);
        font-size: var(--ha-font-size-m, 14px);
      }
      .extra-buttons {
        display: grid;
        gap: 6px;
      }
      .extra-buttons .label {
        margin: 0 2px;
      }

      /* room tiles: the sensor card's own card part, set from this card's sensor part */
      .sensors {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }
      .sensors > tessera-sensor-card {
        ${unsafeCSS(SENSOR_PART_PROPS.map((p) => `--tsr-card-${p.replace(/_/g, "-")}: var(--tsr-sensor-${p.replace(/_/g, "-")}, ${SENSOR_DEFAULTS[p]});`).join("\n"))}
      }
      @media (prefers-reduced-motion: reduce) {
        .power,
        .power-row,
        .mode {
          transition: none;
        }
      }
    `,
    partStyles("climate-card", CLIMATE_PARTS),
  ];

  static getConfigForm(): ConfigForm {
    const select = (options: [string, string][], extra: Record<string, unknown> = {}) => ({
      select: { mode: "dropdown", ...extra, options: options.map(([value, label]) => ({ value, label })) },
    });
    const sections: Schema = {
      name: "sections",
      selector: select(
        [
          ["header", "Header"],
          ["power_row", "Power row"],
          ["target", "Target temperature"],
          ["modes", "Modes"],
          ["extra_controls", "Extra controls"],
          ["sensors", "Room tiles"],
        ],
        { multiple: true, reorder: true },
      ),
    };
    const group = (name: string, title: string, icon: string, schema: Schema[]): Schema => ({
      type: "expandable",
      name,
      title,
      icon,
      schema: [{ type: "grid", name: "", schema }],
    });
    return configForm([
      { name: "entity", required: true, selector: { entity: { domain: ["climate"] } } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { template: {} } },
          { name: "icon", selector: { icon: {} }, context: { icon_entity: "entity" } },
          { name: "preset", selector: select([["panel", "Panel"], ["compact", "Compact"]]) },
          { name: "hide_controls_when_off", selector: { boolean: {} } },
        ],
      },
      sections,
      group("header", "Header", "mdi:page-layout-header", [
        { name: "power_button", selector: { boolean: {} } },
        { name: "show_state", label: "Show current temperature", selector: { boolean: {} } },
      ]),
      group("power_row", "Power row", "mdi:power", [{ name: "show_mode_dropdown", selector: { boolean: {} } }]),
      group("target", "Target temperature", "mdi:thermometer", [
        { name: "style", selector: select([["well", "Well"], ["pill", "Pill"]]) },
        { name: "step", selector: { number: { min: 0.1, max: 5, step: 0.1, mode: "box" } } },
        { name: "debounce", selector: { number: { min: 0, max: 5000, step: 50, mode: "box", unit_of_measurement: "ms" } } },
        { name: "unit", selector: { text: {} } },
        { name: "dual", label: "Low and high setpoints", selector: { boolean: {} } },
        { name: "show_current", label: "Show current temperature", selector: { boolean: {} } },
      ]),
      {
        type: "expandable",
        name: "modes",
        title: "Modes",
        icon: "mdi:thermostat",
        schema: [
          { name: "style", selector: select([["buttons", "Buttons"], ["icons", "Icons"], ["dropdown", "Dropdown"], ["hidden", "Hidden"]]) },
          {
            name: "list",
            selector: {
              object: {
                multiple: true,
                reorder: true,
                label_field: "mode",
                fields: {
                  mode: { label: "Mode", required: true, selector: { text: {} } },
                  name: { label: "Name", selector: { text: {} } },
                  icon: { label: "Icon", selector: { icon: {} } },
                  color: { label: "Colour", selector: { ui_color: {} } },
                },
              },
            },
          },
        ],
      },
      {
        name: "extra_controls",
        selector: {
          object: {
            multiple: true,
            label_field: "attribute",
            fields: {
              attribute: { label: "Control", required: true, selector: select([["fan_mode", "Fan mode"], ["swing_mode", "Swing mode"], ["preset_mode", "Preset"]]) },
              style: { label: "Style", selector: select([["dropdown", "Dropdown"], ["buttons", "Buttons"]]) },
              name: { label: "Name", selector: { text: {} } },
            },
          },
        },
      },
      {
        name: "sensors",
        label: "Room tiles",
        selector: {
          object: {
            multiple: true,
            reorder: true,
            label_field: "name",
            fields: {
              entity: { label: "Entity", required: true, selector: { entity: {} } },
              name: { label: "Name", selector: { text: {} } },
              icon: { label: "Icon", selector: { icon: {} } },
              secondary_entities: { label: "Secondary entities", selector: { entity: { multiple: true } } },
              decimals: { label: "Decimals", selector: { number: { min: 0, max: 6, mode: "box" } } },
              trend: { label: "Trend arrow", selector: { boolean: {} } },
              sparkline: { label: "Sparkline", selector: { boolean: {} } },
              min_max: { label: "Today's minimum and maximum", selector: { boolean: {} } },
              color_thresholds: { label: "Colour thresholds", selector: { object: {} } },
              tap_action: { label: "Tap", selector: { ui_action: {} } },
              hold_action: { label: "Hold", selector: { ui_action: {} } },
              style: { label: "Style", selector: { object: {} } },
            },
          },
        },
      },
      actionsSchema({ icon: false }),
      styleSchema([
        ...CLIMATE_PARTS,
        { name: "sensor", selector: ".sensors > tessera-sensor-card", label: "Room tiles", fallback: { ...SENSOR_DEFAULTS } },
      ]),
      {
        type: "expandable",
        name: "strings",
        title: "Texts",
        icon: "mdi:translate",
        schema: Object.entries(STRINGS).map(([key, label]) => ({ name: key, label, selector: { text: {} } })),
      },
    ]);
  }

  static getStubConfig(_hass: unknown, entities: string[] = []): Partial<ClimateCardConfig> {
    const entity = entities.find((e) => e.startsWith("climate."));
    return entity ? { entity } : {};
  }

  protected override normalizeConfig(config: ClimateCardConfig): ClimateCardConfig {
    return withPreset(config);
  }

  protected override watchedEntities(): string[] {
    const c = this.config!;
    return [...(c.entity ? [c.entity] : []), ...(c.sensors ?? []).flatMap((s) => [s.entity, ...(s.secondary_entities ?? [])].filter((e): e is string => !!e))];
  }

  getCardSize(): number {
    return 2 + (this.config?.sections?.length ?? 0);
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  protected override cardActions() {
    const c = this.config!;
    return {
      entity: c.entity,
      tap_action: c.tap_action ?? (c.entity ? { action: "more-info" as const } : undefined),
      hold_action: c.hold_action ?? (c.entity ? { action: "more-info" as const } : undefined),
      double_tap_action: c.double_tap_action,
    };
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // Send a waiting change now rather than lose it.
    if (this.sendTimer) {
      clearTimeout(this.sendTimer);
      this.sendTimer = undefined;
      this.sendTemperature();
    }
    clearTimeout(this.pendingTimer);
    clearTimeout(this.modeTimer);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // A select's value can only be set once its options exist, so it is set after each render.
    for (const select of this.renderRoot.querySelectorAll<HTMLSelectElement>("select[data-value]")) {
      if (select.value !== select.dataset.value) select.value = select.dataset.value ?? "";
    }
    const entity = this.stateObj();
    const mode = this.pendingMode ?? entity?.state;
    const color = mode && mode !== "off" ? this.modeColor(mode) : undefined;
    if (color) this.style.setProperty("--tsr-hvac-color", color);
    else this.style.removeProperty("--tsr-hvac-color");
    if (!changed.has("hass") || !entity) return;
    // HA confirmed what was sent: drop the pending values.
    const a = entity.attributes;
    const p = this.pending;
    if (p && !this.sendTimer) {
      const same = (x: number | undefined, y: unknown) => x === undefined || (typeof y === "number" && Math.abs(x - y) < 1e-6);
      if (same(p.temperature, a.temperature) && same(p.low, a.target_temp_low) && same(p.high, a.target_temp_high)) this.pending = undefined;
    }
    if (this.pendingMode && entity.state === this.pendingMode) this.pendingMode = undefined;
  }

  // ---- entity facts ----

  /** The temperature unit: the card's `target.unit`, else HA's unit system. */
  private unit(): string {
    return this.config?.target?.unit ?? this.hass?.config?.unit_system?.temperature ?? "°C";
  }

  /** The step for − and +: the card's, else the entity's `target_temp_step`, else 1 for °F and 0.5 for °C. */
  private step(entity: HassEntity): number {
    return this.config?.target?.step ?? entity.attributes.target_temp_step ?? (this.unit().includes("F") ? 1 : 0.5);
  }

  /** Whether the entity uses low and high setpoints now. */
  private isDual(entity: HassEntity): boolean {
    const a = entity.attributes;
    const has = typeof a.target_temp_low === "number" && typeof a.target_temp_high === "number";
    if (this.config?.target?.dual === false) return false;
    return has && (this.config?.target?.dual === true || typeof a.temperature !== "number" || entity.state === "heat_cool");
  }

  /** The HVAC modes the card offers: `modes.list` in its order, else the entity's modes without `off`. */
  private modes(entity: HassEntity): ClimateModeConfig[] {
    const available: string[] = entity.attributes.hvac_modes ?? [];
    const list = this.config?.modes?.list?.map(modeEntry);
    if (list?.length) return list.filter((m) => available.includes(m.mode));
    return available.filter((m) => m !== "off").map((mode) => ({ mode }));
  }

  /** A mode's colour: its own `color`, else HA's `state-climate-<mode>-color`. */
  private modeColor(mode: string): string {
    const own = this.config?.modes?.list?.map(modeEntry).find((m) => m.mode === mode)?.color;
    return own ? computeCssColor(own) : `var(--state-climate-${mode}-color, var(--primary-color))`;
  }

  /** A mode's label: its own `name`, else HA's translated state. */
  private modeName(entity: HassEntity, mode: string): string {
    const own = this.config?.modes?.list?.map(modeEntry).find((m) => m.mode === mode)?.name;
    if (own) return this.text(own);
    return this.hass?.formatEntityState ? this.hass.formatEntityState(entity, mode) : mode;
  }

  /** A mode's icon: its own `icon`, else the usual MDI icon for it. */
  private modeIcon(mode: string): string {
    return this.config?.modes?.list?.map(modeEntry).find((m) => m.mode === mode)?.icon ?? MODE_ICONS[mode] ?? "mdi:thermostat";
  }

  // ---- actions ----

  /** Light haptic feedback for a control tap, unless `haptics: false`. */
  private haptic(): void {
    if (this.config?.haptics !== false) fireEvent(window, "haptic", "light");
  }

  /** Turns the entity on or off, through `turn_on`/`turn_off` when supported, else through its HVAC mode. */
  private togglePower(): void {
    const entity = this.stateObj();
    if (!entity || !this.hass || isUnavailable(entity)) return;
    const features = Number(entity.attributes.supported_features ?? 0);
    const id = { entity_id: entity.entity_id };
    if (entity.state === "off") {
      if (features & TURN_ON) void this.hass.callService("climate", "turn_on", id);
      else {
        const mode = this.modes(entity)[0]?.mode;
        if (mode) this.setMode(mode);
      }
    } else if (features & TURN_OFF) void this.hass.callService("climate", "turn_off", id);
    else if ((entity.attributes.hvac_modes ?? []).includes("off")) this.setMode("off");
    this.haptic();
  }

  /** Sets an HVAC mode and shows it at once; the old one returns if HA does not confirm it within 5 s. */
  private setMode(mode: string): void {
    const entity = this.stateObj();
    if (!entity || !this.hass || mode === entity.state) return;
    this.pendingMode = mode;
    clearTimeout(this.modeTimer);
    this.modeTimer = setTimeout(() => (this.pendingMode = undefined), 5000);
    void this.hass.callService("climate", "set_hvac_mode", { entity_id: entity.entity_id, hvac_mode: mode });
    this.haptic();
  }

  /** Sets a fan, swing or preset mode. */
  private setExtra(attribute: ExtraControlConfig["attribute"], value: string): void {
    const entity = this.stateObj();
    if (!entity || !this.hass) return;
    void this.hass.callService("climate", EXTRA_SERVICES[attribute].service, { entity_id: entity.entity_id, [attribute]: value });
    this.haptic();
  }

  /** One − or + tap: moves the pending setpoint by a step within the entity's range and restarts the debounce. */
  private stepTarget(which: "temperature" | "low" | "high", direction: 1 | -1): void {
    const entity = this.stateObj();
    if (!entity) return;
    const a = entity.attributes;
    const step = this.step(entity);
    const current = this.pending?.[which] ?? (which === "temperature" ? a.temperature : which === "low" ? a.target_temp_low : a.target_temp_high);
    const base = typeof current === "number" ? current : (a.current_temperature ?? 20);
    let next = Math.round((base + direction * step) / step) * step;
    next = Math.min(a.max_temp ?? 35, Math.max(a.min_temp ?? 7, Number(next.toFixed(2))));
    // Low and high keep at least one step apart.
    if (which === "low") next = Math.min(next, (this.pending?.high ?? a.target_temp_high ?? Infinity) - step);
    if (which === "high") next = Math.max(next, (this.pending?.low ?? a.target_temp_low ?? -Infinity) + step);
    this.pending = { ...this.pending, [which]: next };
    this.haptic();
    clearTimeout(this.sendTimer);
    this.sendTimer = setTimeout(() => {
      this.sendTimer = undefined;
      this.sendTemperature();
    }, this.config?.target?.debounce ?? 700);
  }

  /** Sends the pending setpoints in one `set_temperature` call. */
  private sendTemperature(): void {
    const entity = this.stateObj();
    const p = this.pending;
    if (!entity || !this.hass || !p) return;
    const a = entity.attributes;
    const data: Record<string, unknown> = { entity_id: entity.entity_id };
    if (p.low !== undefined || p.high !== undefined) {
      data.target_temp_low = p.low ?? a.target_temp_low;
      data.target_temp_high = p.high ?? a.target_temp_high;
    } else data.temperature = p.temperature;
    void this.hass.callService("climate", "set_temperature", data);
    clearTimeout(this.pendingTimer);
    this.pendingTimer = setTimeout(() => (this.pending = undefined), 5000);
  }

  // ---- rendering ----

  /** A setpoint as text with the unit raised, like the old card. */
  private renderValue(value: unknown, entity: HassEntity) {
    if (typeof value !== "number") return html`<span class="value">—</span>`;
    const lang = this.hass?.locale?.language ?? this.hass?.language;
    const digits = this.step(entity) < 1 ? 1 : 0;
    const text = new Intl.NumberFormat(lang, { maximumFractionDigits: digits }).format(value);
    return html`<span class="value">${text}<sup>${this.unit()}</sup></span>`;
  }

  /** The header: icon, name (tap for more-info), optional current temperature, round power button. */
  private renderHeader(entity: HassEntity | undefined, name: string): TemplateResult {
    const c = this.config!;
    const on = !!entity && entity.state !== "off" && !isUnavailable(entity);
    const hasOff = (entity?.attributes.hvac_modes ?? []).includes("off");
    const icon = c.icon ? this.text(c.icon) : undefined;
    const current = entity?.attributes.current_temperature;
    return html`<div class="header">
      ${c.show_icon === false
        ? nothing
        : icon || !entity
          ? html`<ha-icon class="icon" .icon=${icon ?? "mdi:air-conditioner"}></ha-icon>`
          : html`<ha-state-icon class="icon" .hass=${this.hass} .stateObj=${entity}></ha-state-icon>`}
      <span
        class="name"
        role="button"
        tabindex="0"
        ${gestures({ onAction: (kind) => this.act(this.cardActions(), kind), hasDoubleTap: () => TesseraElement.hasDoubleTap(this.cardActions()) })}
        >${c.show_name === false ? "" : name}</span
      >
      ${c.header?.show_state && typeof current === "number"
        ? html`<span class="meta">${this.formatTemp(current)}</span>`
        : nothing}
      ${c.header?.power_button !== false && hasOff
        ? html`<button class="power ${on ? "on" : ""}" aria-pressed=${String(on)} aria-label=${this.t("power")} ?disabled=${!entity || isUnavailable(entity)} @click=${() => this.togglePower()}>
            <ha-icon icon="mdi:power"></ha-icon>
          </button>`
        : nothing}
    </div>`;
  }

  /** A temperature with the unit, for the header and the current reading. */
  private formatTemp(value: number): string {
    const lang = this.hass?.locale?.language ?? this.hass?.language;
    return `${new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(value)} ${this.unit()}`;
  }

  /** The power row: power icon, state text and the mode dropdown; coloured by the HVAC mode while on. */
  private renderPowerRow(entity: HassEntity | undefined): TemplateResult {
    const c = this.config!;
    const on = !!entity && entity.state !== "off" && !isUnavailable(entity);
    const text = entity && this.hass ? (c.state_content !== undefined ? stateContent(this.hass, entity, c.state_content) : formatState(this.hass, entity)) : "—";
    const powerActions = {
      entity: c.entity,
      tap_action: c.tap_action ?? { action: "toggle" as const },
      hold_action: c.hold_action ?? { action: "more-info" as const },
      double_tap_action: c.double_tap_action,
    };
    return html`<div
      class="power-row ${on ? "on" : ""}"
      role="button"
      tabindex="0"
      aria-pressed=${String(on)}
      ${gestures({
        onAction: (kind) => (kind === "tap" && !c.tap_action ? this.togglePower() : this.act(powerActions, kind)),
        hasDoubleTap: () => TesseraElement.hasDoubleTap(powerActions),
      })}
    >
      <span class="power-icon"><ha-icon icon="mdi:power"></ha-icon></span>
      <span class="row-state">${text}</span>
      ${c.power_row?.show_mode_dropdown !== false && entity ? this.renderModeDropdown(entity) : nothing}
    </div>`;
  }

  /** The target section: one setpoint, or low and high side by side, each with − and +. */
  private renderTarget(entity: HassEntity | undefined): TemplateResult {
    const c = this.config!;
    const style = c.target?.style ?? "well";
    if (!entity) return html`<div class="target ${style}"><div class="setpoint"><div class="reading">${html`<span class="value">—</span>`}</div></div></div>`;
    const a = entity.attributes;
    const p = this.pending;
    const unavailable = isUnavailable(entity);
    const setpoint = (which: "temperature" | "low" | "high", value: unknown, label?: string) => html`<div class="setpoint">
      <button class="step" aria-label=${this.t("decrease")} ?disabled=${unavailable} @click=${() => this.stepTarget(which, -1)}>
        <ha-icon icon="mdi:minus"></ha-icon>
      </button>
      <div class="reading" ${gestures({ onAction: (kind) => this.act(this.cardActions(), kind), hasDoubleTap: () => false })}>
        ${this.renderValue(value, entity)}
        ${label ? html`<div class="label">${label}</div>` : nothing}
        ${!label && c.target?.show_current && typeof a.current_temperature === "number"
          ? html`<div class="current">${this.t("current", { value: this.formatTemp(a.current_temperature) })}</div>`
          : nothing}
      </div>
      <button class="step" aria-label=${this.t("increase")} ?disabled=${unavailable} @click=${() => this.stepTarget(which, 1)}>
        <ha-icon icon="mdi:plus"></ha-icon>
      </button>
    </div>`;
    if (this.isDual(entity)) {
      return html`<div class="target ${style} dual dim">
        ${setpoint("low", p?.low ?? a.target_temp_low, this.t("low"))} ${setpoint("high", p?.high ?? a.target_temp_high, this.t("high"))}
      </div>`;
    }
    return html`<div class="target ${style} dim">${setpoint("temperature", p?.temperature ?? a.temperature)}</div>`;
  }

  /** The HVAC mode dropdown (with `off` when the entity has it). */
  private renderModeDropdown(entity: HassEntity): TemplateResult {
    const modes = this.modes(entity);
    const current = this.pendingMode ?? entity.state;
    const all = (entity.attributes.hvac_modes ?? []).includes("off") && !modes.some((m) => m.mode === "off") ? [...modes, { mode: "off" }] : modes;
    return html`<span class="select"><select
      class="dropdown"
      aria-label=${entityName(entity)}
      data-value=${current}
      @pointerdown=${stop}
      @pointerup=${stop}
      @keydown=${stop}
      @click=${stop}
      @change=${(e: Event) => this.setMode((e.target as HTMLSelectElement).value)}
    >
      ${all.map((m) => html`<option value=${m.mode} ?selected=${m.mode === current}>${this.modeName(entity, m.mode)}</option>`)}
    </select><ha-icon class="chevron" icon="mdi:chevron-down"></ha-icon></span>`;
  }

  /** The HVAC modes as buttons with names, as icons, or as a dropdown. */
  private renderModes(entity: HassEntity | undefined): TemplateResult | typeof nothing {
    const style = this.config!.modes?.style ?? "buttons";
    if (!entity || style === "hidden") return nothing;
    if (style === "dropdown") return html`<div class="extra">${this.renderModeDropdown(entity)}</div>`;
    const modes = this.modes(entity);
    const current = this.pendingMode ?? entity.state;
    return html`<div class="modes ${style}" style="--tsr-mode-count:${modes.length || 1}">
      ${modes.map(
        (m) => html`<button
          class="mode ${m.mode === current ? "active" : ""}"
          style="--tsr-hvac-mode-color:${this.modeColor(m.mode)}"
          aria-pressed=${String(m.mode === current)}
          aria-label=${this.modeName(entity, m.mode)}
          ?disabled=${isUnavailable(entity)}
          @click=${() => this.setMode(m.mode)}
        >
          <ha-icon .icon=${this.modeIcon(m.mode)}></ha-icon>
          ${style === "buttons" ? html`<span>${this.modeName(entity, m.mode)}</span>` : nothing}
        </button>`,
      )}
    </div>`;
  }

  /** Fan, swing and preset controls, each as a dropdown or a row of buttons. */
  private renderExtras(entity: HassEntity | undefined): TemplateResult | typeof nothing {
    const controls = this.config!.extra_controls ?? [];
    if (!entity || !controls.length || !this.hass) return nothing;
    const hass = this.hass;
    return html`${controls.map((ctrl) => {
      const info = EXTRA_SERVICES[ctrl.attribute];
      const options: string[] = entity.attributes[info?.list] ?? [];
      if (!info || !options.length) return nothing;
      const current = entity.attributes[ctrl.attribute];
      const label = ctrl.name ? this.text(ctrl.name) : (hass.formatEntityAttributeName?.(entity, ctrl.attribute) ?? ctrl.attribute.replace(/_/g, " "));
      const optionName = (o: string) => hass.formatEntityAttributeValue?.(entity, ctrl.attribute, o) ?? o;
      if (ctrl.style === "buttons") {
        return html`<div class="extra-buttons dim">
          <span class="label">${label}</span>
          <div class="modes" style="--tsr-mode-count:${Math.min(options.length, 4)}">
            ${options.map(
              (o) => html`<button class="mode ${o === current ? "active" : ""}" aria-pressed=${String(o === current)} @click=${() => this.setExtra(ctrl.attribute, o)}>
                <span>${optionName(o)}</span>
              </button>`,
            )}
          </div>
        </div>`;
      }
      return html`<label class="extra dim">
        <span>${label}</span>
        <span class="select"
          ><select class="dropdown" data-value=${current ?? ""} @change=${(e: Event) => this.setExtra(ctrl.attribute, (e.target as HTMLSelectElement).value)}>
            ${options.map((o) => html`<option value=${o} ?selected=${o === current}>${optionName(o)}</option>`)}
          </select><ha-icon class="chevron" icon="mdi:chevron-down"></ha-icon
        ></span>
      </label>`;
    })}`;
  }

  /** The room tiles, drawn by the sensor card in a two-column grid. */
  private renderSensors(): TemplateResult | typeof nothing {
    const sensors = this.config!.sensors ?? [];
    if (!sensors.length) return nothing;
    return html`<div class="sensors">${sensors.map((s) => html`<tessera-sensor-card .hass=${this.hass} .tile=${s}></tessera-sensor-card>`)}</div>`;
  }

  protected override render() {
    const c = this.config!;
    const entity = this.stateObj();
    const unavailable = !entity || isUnavailable(entity);
    const off = entity?.state === "off";
    const name = c.name !== undefined ? this.text(c.name) : entityName(entity);
    const hideControls = off && c.hide_controls_when_off;
    const sections = c.sections ?? [];
    const draw = (section: ClimateSection) => {
      switch (section) {
        case "header":
          return this.renderHeader(entity, name);
        case "power_row":
          return this.renderPowerRow(entity);
        case "target":
          return hideControls ? nothing : html`<div class="controls">${this.renderTarget(entity)}</div>`;
        case "modes":
          return hideControls ? nothing : html`<div class="controls">${this.renderModes(entity)}</div>`;
        case "extra_controls":
          return hideControls ? nothing : html`<div class="controls">${this.renderExtras(entity)}</div>`;
        case "sensors":
          return this.renderSensors();
        default:
          return nothing;
      }
    };
    return html`${this.renderUserStyles()}
      <ha-card class="${off ? "off" : ""} ${unavailable ? "unavailable" : ""}">${sections.map(draw)}</ha-card>`;
  }
}

/** Keeps a dropdown's own pointer events from reaching the row's gestures. */
const stop = (e: Event) => e.stopPropagation();

