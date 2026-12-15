// The number list card `tessera-number-list-card`: rows of sliders for any value entity, with an optional selector on top.
import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from "lit";
import { state } from "lit/decorators.js";
import { styleMap } from "lit/directives/style-map.js";
import { fireEvent } from "../shared/actions";
import { TesseraElement } from "../shared/base";
import { computeCssColor, domainOf, isActive, isUnavailable, stateColor } from "../shared/colors";
import { actionsSchema, configForm, styleSchema, type ConfigForm, type Schema } from "../shared/editor";
import { entityName } from "../shared/entity";
import { NUMBER_DOMAINS, numberInfo, snap, stepDecimals, type NumberInfo, type Setpoint } from "../shared/number";
import { SEGMENT_PARTS, segmentedEntities, type SegmentedConfig } from "../shared/segmented";
import { hostStyleVars, partStyles, partVar, type PartDefinition } from "../shared/style";
import type { BaseCardConfig, HassEntity, PartStyle } from "../shared/types";
import { segmentedSchema } from "./segmented-card";

/** One row of the number list. */
export interface NumberRowConfig {
  entity: string;
  name?: string;
  icon?: string;
  color?: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  step_buttons?: boolean;
  slider_style?: "thin" | "thick";
  /** Climate only: which setpoint; by default the single target, or low and high as two rows. */
  setpoint?: Setpoint;
  style?: Record<string, PartStyle>;
}

/** Config of `tessera-number-list-card`. */
export interface NumberListCardConfig extends BaseCardConfig {
  title?: string;
  entities?: (string | NumberRowConfig)[];
  slider_style?: "thin" | "thick";
  step_buttons?: boolean;
  show_value?: boolean;
  value_position?: "right" | "above";
  live_update?: boolean;
  selector?: SegmentedConfig;
}

const ROW_COLOR = "var(--tsr-row-color, var(--primary-color))";
const TRACK = unsafeCSS(partVar("number-list-card", "track", "background_color", "var(--ha-color-fill-neutral-normal-resting, rgba(127, 127, 127, 0.25))"));
const FILL = unsafeCSS(partVar("number-list-card", "fill", "background_color", ROW_COLOR));
const THUMB = unsafeCSS(partVar("number-list-card", "thumb", "background_color", "#fff"));

/** Style parts of the number list. `track`, `fill` and `thumb` style the slider; segment parts style the selector. */
export const NUMBER_LIST_PARTS: readonly PartDefinition[] = [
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
  { name: "header_icon", selector: ".header ha-icon", label: "Header icon", fallback: { color: "var(--primary-color)", icon_size: "22px" } },
  { name: "title", selector: ".header .title", label: "Title", fallback: { color: "var(--primary-text-color)", font_size: "var(--ha-font-size-l, 18px)", font_weight: "800" } },
  { name: "row", selector: ".row", label: "Row", fallback: { background_color: "transparent", border_radius: "12px" } },
  { name: "label", selector: ".label", label: "Row name", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-m, 14px)" } },
  { name: "icon", selector: ".label ha-icon", label: "Row icon", fallback: { color: "var(--secondary-text-color)", icon_size: "18px" } },
  { name: "track", selector: ".slider", label: "Slider track", fallback: { background_color: "var(--ha-color-fill-neutral-normal-resting)" } },
  { name: "fill", selector: ".slider", label: "Slider fill", fallback: { background_color: ROW_COLOR } },
  { name: "thumb", selector: ".slider", label: "Slider thumb", fallback: { background_color: "#fff" } },
  { name: "value", selector: ".value", label: "Value", fallback: { color: "var(--primary-text-color)", font_size: "var(--ha-font-size-m, 15px)", font_weight: "800" } },
  {
    name: "step_button",
    selector: ".step",
    label: "− and + buttons",
    fallback: { background_color: "var(--ha-color-fill-neutral-quiet-resting, var(--secondary-background-color))", color: "var(--primary-text-color)", border_radius: "12px", icon_size: "20px" },
  },
  ...SEGMENT_PARTS,
];

/** Parts drawn with plain rules; the slider parts go into its pseudo-elements by hand. */
const RULE_PARTS = NUMBER_LIST_PARTS.filter((p) => !["track", "fill", "thumb"].includes(p.name) && !SEGMENT_PARTS.includes(p));

const STRINGS = { low: "{name} · low", high: "{name} · high", decrease: "Decrease", increase: "Increase" };

/** A row with its setpoint resolved. */
interface Row extends NumberRowConfig {
  key: string;
}

/**
 * Rows of sliders for any value entity: number helpers, light brightness, cover position, volume, fan speed and
 * climate setpoints (low and high as two rows for heat_cool). Thin Dom-style tracks or thick bars, optional − and +
 * buttons with a debounce, the value on the right or above, and an optional segmented selector on top.
 */
export class TesseraNumberListCard extends TesseraElement<NumberListCardConfig> {
  protected static override readonly defaultStrings: Record<string, string> = STRINGS;

  /** Values shown while dragging or waiting for HA, by row key. */
  @state() private pending: Record<string, number> = {};
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private sentAt = new Map<string, number>();
  private dragging = new Set<string>();

  static override styles = [
    css`
      :host {
        display: block;
      }
      ha-card {
        display: grid;
        gap: 2px;
        padding: 12px;
        box-sizing: border-box;
        height: 100%;
      }
      .header {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 40px;
        margin: 0 2px 6px;
      }
      tessera-segmented {
        margin: 0 0 10px;
      }
      .row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 4px 12px;
        padding: 8px 4px;
      }
      .row.unavailable {
        opacity: 0.45;
      }
      .label {
        grid-column: 1 / -1;
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .row.above .label {
        grid-column: 1;
      }
      .row.above .value {
        grid-column: 2;
        grid-row: 1;
      }
      .controls {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .row.above .controls {
        grid-column: 1 / -1;
      }
      .value {
        min-width: 64px;
        text-align: right;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }
      .step {
        font: inherit;
        border: none;
        cursor: pointer;
        width: 36px;
        height: 36px;
        flex: none;
        display: grid;
        place-items: center;
        -webkit-tap-highlight-color: transparent;
      }
      .step:disabled,
      .slider:disabled {
        cursor: default;
      }
      .step:focus-visible,
      .slider:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      .slider {
        -webkit-appearance: none;
        appearance: none;
        flex: 1 1 auto;
        width: 100%;
        min-width: 0;
        height: 28px;
        margin: 0;
        background: transparent;
        cursor: pointer;
        --tsr-track: linear-gradient(90deg, ${FILL} var(--p, 50%), ${TRACK} var(--p, 50%));
      }
      .slider::-webkit-slider-runnable-track {
        height: 6px;
        border-radius: 3px;
        background: var(--tsr-track);
      }
      .slider::-moz-range-track {
        height: 6px;
        border-radius: 3px;
        background: var(--tsr-track);
      }
      .slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        width: 22px;
        height: 22px;
        border-radius: 50%;
        background: ${THUMB};
        margin-top: -8px;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
      }
      .slider::-moz-range-thumb {
        width: 22px;
        height: 22px;
        border: 0;
        border-radius: 50%;
        background: ${THUMB};
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
      }
      .slider.thick {
        height: var(--control-slider-thickness, 40px);
      }
      .slider.thick::-webkit-slider-runnable-track {
        height: var(--control-slider-thickness, 40px);
        border-radius: var(--control-slider-border-radius, 12px);
      }
      .slider.thick::-moz-range-track {
        height: var(--control-slider-thickness, 40px);
        border-radius: var(--control-slider-border-radius, 12px);
      }
      .slider.thick::-webkit-slider-thumb {
        width: 4px;
        height: 24px;
        border-radius: 2px;
        margin-top: calc((var(--control-slider-thickness, 40px) - 24px) / 2);
        box-shadow: none;
      }
      .slider.thick::-moz-range-thumb {
        width: 4px;
        height: 24px;
        border-radius: 2px;
        box-shadow: none;
      }
    `,
    partStyles("number-list-card", RULE_PARTS),
  ];

  static getConfigForm(): ConfigForm {
    const sliderStyle = { select: { mode: "dropdown", options: [{ value: "thin", label: "Thin track" }, { value: "thick", label: "Thick bar" }] } };
    const rows: Schema = {
      name: "entities",
      selector: {
        object: {
          multiple: true,
          reorder: true,
          label_field: "name",
          description_field: "entity",
          fields: {
            entity: { label: "Entity", required: true, selector: { entity: { domain: [...NUMBER_DOMAINS] } } },
            name: { label: "Name", selector: { text: {} } },
            icon: { label: "Icon", selector: { icon: {} } },
            color: { label: "Colour", selector: { ui_color: { include_state: true } } },
            unit: { label: "Unit", selector: { text: {} } },
            min: { label: "Minimum", selector: { number: { mode: "box", step: "any" } } },
            max: { label: "Maximum", selector: { number: { mode: "box", step: "any" } } },
            step: { label: "Step", selector: { number: { mode: "box", step: "any" } } },
            step_buttons: { label: "− and + buttons", selector: { boolean: {} } },
            slider_style: { label: "Slider style", selector: sliderStyle },
            setpoint: {
              label: "Climate setpoint",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "temperature", label: "Target" },
                    { value: "target_temp_low", label: "Low" },
                    { value: "target_temp_high", label: "High" },
                  ],
                },
              },
            },
            style: { label: "Style (parts)", selector: { object: {} } },
          },
        },
      },
    };
    return configForm([
      {
        type: "grid",
        name: "",
        schema: [
          { name: "title", selector: { template: {} } },
          { name: "icon", selector: { icon: {} } },
        ],
      },
      rows,
      {
        type: "grid",
        name: "",
        schema: [
          { name: "slider_style", selector: sliderStyle },
          { name: "value_position", selector: { select: { mode: "dropdown", options: [{ value: "right", label: "Right" }, { value: "above", label: "Above" }] } } },
          { name: "color", selector: { ui_color: { include_state: true, include_none: true } } },
          { name: "step_buttons", selector: { boolean: {} } },
          { name: "show_value", selector: { boolean: {} }, default: true },
          { name: "live_update", label: "Send while dragging", selector: { boolean: {} } },
        ],
      },
      { type: "expandable", name: "selector", title: "Selector on top", icon: "mdi:toggle-switch-outline", schema: segmentedSchema() },
      actionsSchema({ icon: false }),
      styleSchema(NUMBER_LIST_PARTS),
      {
        type: "expandable",
        name: "strings",
        title: "Texts",
        icon: "mdi:translate",
        schema: Object.entries(STRINGS).map(([key, label]) => ({ name: key, label, selector: { text: {} } })),
      },
    ]);
  }

  static getStubConfig(_hass: unknown, entities: string[] = []): Partial<NumberListCardConfig> {
    const found = entities.filter((e) => e.startsWith("input_number.") || e.startsWith("number.")).slice(0, 3);
    return found.length ? { entities: found } : { entities: [] };
  }

  protected override watchedEntities(): string[] {
    const c = this.config!;
    return [...(c.entities ?? []).map((r) => (typeof r === "string" ? r : r.entity)), ...segmentedEntities(c.selector)];
  }

  getCardSize(): number {
    return 1 + (this.config?.entities?.length ?? 0);
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
  }

  /** The rows, with climate entities in heat_cool split into a low and a high row. */
  private rows(): Row[] {
    const out: Row[] = [];
    for (const item of this.config!.entities ?? []) {
      const row: NumberRowConfig = typeof item === "string" ? { entity: item } : item;
      const entity = this.hass?.states[row.entity];
      const a = entity?.attributes;
      if (entity && domainOf(row.entity) === "climate" && !row.setpoint && typeof a?.temperature !== "number" && typeof a?.target_temp_low === "number") {
        const name = row.name ?? entityName(entity);
        out.push({ ...row, setpoint: "target_temp_low", name: this.t("low", { name }), key: `${row.entity}|target_temp_low` });
        out.push({ ...row, setpoint: "target_temp_high", name: this.t("high", { name }), key: `${row.entity}|target_temp_high` });
      } else out.push({ ...row, key: `${row.entity}|${row.setpoint ?? ""}` });
    }
    return out;
  }

  /** A row's number with the row's own range, step and unit applied. */
  private info(row: Row, entity: HassEntity): NumberInfo | undefined {
    const base = numberInfo(entity, row.setpoint, this.hass?.config?.unit_system?.temperature ?? "°C");
    if (!base) return undefined;
    const min = row.min ?? base.min;
    const max = row.max ?? base.max;
    return { ...base, min, max: max > min ? max : min + 1, step: row.step ?? base.step, unit: row.unit ?? base.unit };
  }

  /** The track colour: the row's, the card's, else the entity's state colour (primary for numbers and climate). */
  private color(row: Row, entity: HassEntity): string {
    const own = row.color ?? this.config!.color;
    if (own) return own === "state" ? stateColor(entity) : computeCssColor(this.text(own));
    const domain = domainOf(entity.entity_id);
    if (["input_number", "number", "climate"].includes(domain) || !isActive(entity)) return "var(--primary-color)";
    return stateColor(entity);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!changed.has("hass") || !Object.keys(this.pending).length) return;
    // Drop pending values HA has confirmed.
    const next = { ...this.pending };
    let dropped = false;
    for (const row of this.rows()) {
      const entity = this.hass?.states[row.entity];
      const info = entity ? this.info(row, entity) : undefined;
      const p = next[row.key];
      if (p === undefined || !info || this.dragging.has(row.key) || this.timers.has(`send:${row.key}`)) continue;
      if (Math.abs(info.value - p) < info.step / 2) {
        delete next[row.key];
        dropped = true;
      }
    }
    if (dropped) this.pending = next;
  }

  /** Sends a row's value; keeps showing it until HA confirms it, at most 4 s. */
  private send(row: Row, value: number): void {
    const entity = this.hass?.states[row.entity];
    const info = entity ? this.info(row, entity) : undefined;
    if (!info || !this.hass) return;
    const call = info.call(value);
    this.sentAt.set(row.key, Date.now());
    void this.hass.callService(call.domain, call.service, call.data);
    clearTimeout(this.timers.get(`clear:${row.key}`));
    this.timers.set(
      `clear:${row.key}`,
      setTimeout(() => {
        this.timers.delete(`clear:${row.key}`);
        if (this.dragging.has(row.key)) return;
        const { [row.key]: _gone, ...rest } = this.pending;
        this.pending = rest;
      }, 4000),
    );
  }

  /** Slider input: shows the value, and while `live_update` sends it at most every 200 ms. */
  private onInput(row: Row, e: Event): void {
    const value = Number((e.target as HTMLInputElement).value);
    this.dragging.add(row.key);
    this.pending = { ...this.pending, [row.key]: value };
    if (this.config!.live_update && Date.now() - (this.sentAt.get(row.key) ?? 0) >= 200) this.send(row, value);
  }

  /** Slider release: sends the final value. */
  private onChange(row: Row, e: Event): void {
    const value = Number((e.target as HTMLInputElement).value);
    this.dragging.delete(row.key);
    this.pending = { ...this.pending, [row.key]: value };
    if (this.config!.haptics !== false) fireEvent(window, "haptic", "light");
    this.send(row, value);
  }

  /** One − or + tap: moves the value a step and sends it after 700 ms without another tap. */
  private stepRow(row: Row, info: NumberInfo, direction: 1 | -1): void {
    const current = this.pending[row.key] ?? info.value;
    const value = snap(current + direction * info.step, info.min, info.max, info.step);
    this.pending = { ...this.pending, [row.key]: value };
    if (this.config!.haptics !== false) fireEvent(window, "haptic", "light");
    const key = `send:${row.key}`;
    clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        this.send(row, value);
      }, 700),
    );
  }

  /** A value with as many decimals as the step needs, and the unit. */
  private format(value: number, info: NumberInfo): string {
    const lang = this.hass?.locale?.language ?? this.hass?.language;
    const digits = stepDecimals(info.step);
    const text = new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
    return info.unit ? `${text} ${info.unit}` : text;
  }

  /** One row: label, slider (with − and + when asked) and value. */
  private renderRow(row: Row): TemplateResult | typeof nothing {
    const c = this.config!;
    const entity = this.hass?.states[row.entity];
    if (!entity) return nothing;
    const info = this.info(row, entity);
    if (!info) return nothing;
    const unavailable = isUnavailable(entity);
    const value = this.pending[row.key] ?? info.value;
    const percent = Number.isFinite(value) ? Math.min(100, Math.max(0, ((value - info.min) / (info.max - info.min)) * 100)) : 0;
    const name = row.name !== undefined ? this.text(row.name) : entityName(entity);
    const stepButtons = row.step_buttons ?? c.step_buttons;
    const thick = (row.slider_style ?? c.slider_style) === "thick";
    const above = c.value_position === "above";
    const style = { ...hostStyleVars(row.style), "--tsr-row-color": this.color(row, entity), "--p": `${percent}%` };
    const step = (direction: 1 | -1) =>
      html`<button class="step" aria-label=${this.t(direction > 0 ? "increase" : "decrease")} ?disabled=${unavailable} @click=${() => this.stepRow(row, info, direction)}>
        <ha-icon .icon=${direction > 0 ? "mdi:plus" : "mdi:minus"}></ha-icon>
      </button>`;
    return html`<div class="row ${above ? "above" : ""} ${unavailable ? "unavailable" : ""}" style=${styleMap(style)}>
      <span class="label">${row.icon ? html`<ha-icon .icon=${this.text(row.icon)}></ha-icon>` : nothing}${name}</span>
      <div class="controls">
        ${stepButtons ? step(-1) : nothing}
        <input
          class="slider ${thick ? "thick" : ""}"
          type="range"
          min=${info.min}
          max=${info.max}
          step=${info.step}
          .value=${String(Number.isFinite(value) ? value : info.min)}
          aria-label=${name}
          aria-valuetext=${this.format(value, info)}
          ?disabled=${unavailable}
          @input=${(e: Event) => this.onInput(row, e)}
          @change=${(e: Event) => this.onChange(row, e)}
        />
        ${stepButtons ? step(1) : nothing}
      </div>
      ${c.show_value !== false ? html`<output class="value">${unavailable ? "—" : this.format(value, info)}</output>` : nothing}
    </div>`;
  }

  protected override render() {
    const c = this.config!;
    const title = this.text(c.title);
    const icon = c.icon ? this.text(c.icon) : undefined;
    return html`${this.renderUserStyles()}
      <ha-card>
        ${title || icon ? html`<div class="header">${icon ? html`<ha-icon .icon=${icon}></ha-icon>` : nothing}<span class="title">${title}</span></div>` : nothing}
        ${c.selector && (c.selector.entity || c.selector.options?.length) ? html`<tessera-segmented .hass=${this.hass} .segment=${c.selector}></tessera-segmented>` : nothing}
        ${this.rows().map((row) => this.renderRow(row))}
      </ha-card>`;
  }
}
