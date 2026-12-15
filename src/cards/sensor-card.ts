// The sensor card `tessera-sensor-card`: a room tile with a big value, secondary values and optional extras.
import { css, html, nothing, svg, type PropertyValues } from "lit";
import { state } from "lit/decorators.js";
import { TesseraElement } from "../shared/base";
import { areaPath, bucket, linePath, thresholdColor } from "../shared/chart";
import { computeCssColor, isUnavailable } from "../shared/colors";
import { actionsSchema, configForm, styleSchema, type ConfigForm, type Schema } from "../shared/editor";
import { entityName, formatState } from "../shared/entity";
import { gestures } from "../shared/gestures";
import { fetchHistory, fetchTodayMinMax, trendDirection, type MinMax, type Point } from "../shared/history";
import { partStyles, type PartDefinition } from "../shared/style";
import type { BaseCardConfig, HassEntity } from "../shared/types";

/** `trend:` options: an arrow from the change over `period` hours. */
export interface TrendConfig {
  show?: boolean;
  period?: number;
  threshold?: number;
}

/** `sparkline:` options: a small line of the last `hours`. */
export interface SparklineConfig {
  show?: boolean;
  hours?: number;
  position?: "under" | "background";
  line_width?: number;
  fill?: boolean;
}

/** `min_max:` options: today's minimum and maximum. */
export interface MinMaxConfig {
  show?: boolean;
}

/** One `color_thresholds` entry: the colour applies from `value` upward. Same format as the graph card. */
export interface ColorThreshold {
  value: number;
  color: string;
}

/** Config of `tessera-sensor-card`. */
export interface SensorCardConfig extends BaseCardConfig {
  secondary_entities?: string[];
  decimals?: number;
  unit?: string;
  trend?: TrendConfig;
  sparkline?: SparklineConfig;
  min_max?: MinMaxConfig;
  color_thresholds?: ColorThreshold[];
}

const VALUE_COLOR = "var(--tsr-value-color-auto, var(--primary-text-color))";

/** Style parts of the sensor card. */
export const SENSOR_PARTS: readonly PartDefinition[] = [
  {
    name: "card",
    selector: "ha-card",
    label: "Card",
    fallback: {
      background_color: "var(--ha-color-fill-neutral-quiet-resting, var(--ha-card-background))",
      blur: "var(--ha-card-backdrop-filter, none)",
      border_radius: "var(--ha-border-radius-xl, 16px)",
      border_width: "var(--ha-card-border-width, 1px)",
      border_color: "var(--ha-card-border-color, var(--divider-color))",
      box_shadow: "var(--ha-card-box-shadow, none)",
    },
  },
  { name: "icon", selector: ".icon", label: "Icon", fallback: { color: "var(--secondary-text-color)", icon_size: "20px" } },
  {
    name: "name",
    selector: ".name",
    label: "Name",
    fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-s, 12.5px)", font_weight: "var(--ha-font-weight-medium, 600)" },
  },
  { name: "value", selector: ".value", label: "Value", fallback: { color: VALUE_COLOR, font_size: "var(--ha-font-size-l, 16px)", font_weight: "800" } },
  {
    name: "secondary",
    selector: ".secondary",
    label: "Secondary values",
    fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-s, 13px)", font_weight: "var(--ha-font-weight-medium, 600)" },
  },
  { name: "trend", selector: ".trend", label: "Trend arrow", fallback: { color: "var(--secondary-text-color)", icon_size: "16px" } },
  { name: "min_max", selector: ".min-max", label: "Minimum and maximum", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-xs, 11px)" } },
  { name: "sparkline", selector: ".sparkline", label: "Sparkline", fallback: { color: "var(--tsr-value-color-auto, var(--primary-color))" } },
];

const TREND_ICONS = { up: "mdi:arrow-top-right", down: "mdi:arrow-bottom-right", flat: "mdi:arrow-right" } as const;
const STRINGS = { min: "Min {value}", max: "Max {value}", trend_up: "Rising", trend_down: "Falling", trend_flat: "Steady" };
const REFRESH_MS = 10 * 60_000;
const SPARK_W = 100;
const SPARK_H = 24;

/** The number of a state, or NaN. */
function numeric(entity: HassEntity | undefined): number {
  return entity && !isUnavailable(entity) && entity.state !== "" ? Number(entity.state) : NaN;
}

/**
 * One sensor as a tile: icon, name, the main value with unit, smaller secondary values (for example humidity next
 * to temperature), and optional extras: a trend arrow, a sparkline, today's minimum and maximum, and a value colour
 * from `color_thresholds`. The climate card's `sensors:` list draws these tiles.
 */
export class TesseraSensorCard extends TesseraElement<SensorCardConfig> {
  protected static override readonly defaultStrings: Record<string, string> = STRINGS;

  @state() private history?: Point[];
  @state() private minMax?: MinMax;
  private loadedKey?: string;
  private refresh?: ReturnType<typeof setInterval>;

  private tileConfig?: Omit<SensorCardConfig, "type">;

  /** Sets the config from another card's list entry (the climate card's `sensors:`), without a `type`. */
  set tile(config: Omit<SensorCardConfig, "type">) {
    if (config === this.tileConfig) return;
    this.tileConfig = config;
    this.setConfig({ type: "custom:tessera-sensor-card", ...config });
  }

  static override styles = [
    css`
      :host {
        display: block;
        height: 100%;
      }
      ha-card {
        position: relative;
        height: 100%;
        min-height: 56px;
        box-sizing: border-box;
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) auto;
        grid-template-areas: "icon name extras" "icon value extras";
        align-content: center;
        align-items: center;
        gap: 0 8px;
        padding: 8px 10px;
        overflow: hidden;
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        -webkit-tap-highlight-color: transparent;
        outline: none;
      }
      ha-card.no-name {
        grid-template-areas: "icon value extras";
      }
      ha-card:focus-visible {
        box-shadow: 0 0 0 2px var(--primary-color);
      }
      .icon {
        grid-area: icon;
        position: relative;
        z-index: 1;
      }
      .name {
        grid-area: name;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 1.25;
        position: relative;
        z-index: 1;
      }
      .line {
        grid-area: value;
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        line-height: 1.3;
        position: relative;
        z-index: 1;
      }
      .value,
      .secondary {
        white-space: nowrap;
      }
      .secondary {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .trend {
        flex: none;
        display: flex;
      }
      .min-max {
        grid-area: extras;
        display: grid;
        justify-items: end;
        line-height: 1.3;
        white-space: nowrap;
        position: relative;
        z-index: 1;
      }
      .sparkline {
        display: block;
        overflow: visible;
      }
      .sparkline.under {
        grid-column: 1 / -1;
        width: 100%;
        height: 28px;
        margin-top: 6px;
      }
      .sparkline.background {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        width: 100%;
        height: 55%;
        opacity: 0.35;
        z-index: 0;
        pointer-events: none;
      }
      .sparkline path.area {
        fill: currentColor;
        opacity: 0.18;
        stroke: none;
      }
      .sparkline path.line {
        fill: none;
        stroke: currentColor;
        stroke-width: var(--tsr-sparkline-width, 2px);
        stroke-linecap: round;
        stroke-linejoin: round;
        vector-effect: non-scaling-stroke;
      }
    `,
    partStyles("sensor-card", SENSOR_PARTS),
  ];

  static getConfigForm(): ConfigForm {
    const extras: Schema = {
      type: "expandable",
      name: "",
      flatten: true,
      title: "Extras",
      icon: "mdi:chart-line-variant",
      schema: [
        {
          type: "expandable",
          name: "trend",
          title: "Trend arrow",
          schema: [
            {
              type: "grid",
              name: "",
              schema: [
                { name: "show", selector: { boolean: {} } },
                { name: "period", label: "Period (hours)", selector: { number: { min: 0.25, max: 48, step: 0.25, mode: "box", unit_of_measurement: "h" } } },
                { name: "threshold", label: "Flat below", selector: { number: { min: 0, step: 0.01, mode: "box" } } },
              ],
            },
          ],
        },
        {
          type: "expandable",
          name: "sparkline",
          title: "Sparkline",
          schema: [
            {
              type: "grid",
              name: "",
              schema: [
                { name: "show", selector: { boolean: {} } },
                { name: "hours", selector: { number: { min: 1, max: 168, step: 1, mode: "box", unit_of_measurement: "h" } } },
                {
                  name: "position",
                  selector: { select: { mode: "dropdown", options: [{ value: "under", label: "Under the value" }, { value: "background", label: "Behind the tile" }] } },
                },
                { name: "line_width", selector: { number: { min: 1, max: 6, step: 0.5, mode: "box", unit_of_measurement: "px" } } },
                { name: "fill", selector: { boolean: {} } },
              ],
            },
          ],
        },
        { type: "expandable", name: "min_max", title: "Today's minimum and maximum", schema: [{ name: "show", selector: { boolean: {} } }] },
        {
          name: "color_thresholds",
          selector: {
            object: {
              multiple: true,
              label_field: "value",
              fields: {
                value: { label: "From value", required: true, selector: { number: { mode: "box", step: "any" } } },
                color: { label: "Colour", required: true, selector: { ui_color: {} } },
              },
            },
          },
        },
      ],
    };
    return configForm([
      { name: "entity", selector: { entity: { domain: ["sensor", "number", "input_number", "counter"] } } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { template: {} } },
          { name: "icon", selector: { icon: {} }, context: { icon_entity: "entity" } },
          { name: "unit", selector: { text: {} } },
          { name: "decimals", selector: { number: { min: 0, max: 6, step: 1, mode: "box" } } },
        ],
      },
      { name: "secondary_entities", selector: { entity: { multiple: true } } },
      {
        type: "grid",
        name: "",
        column_min_width: "120px",
        schema: [
          { name: "show_name", selector: { boolean: {} }, default: true },
          { name: "show_icon", selector: { boolean: {} }, default: true },
          { name: "show_state", label: "Show value", selector: { boolean: {} }, default: true },
        ],
      },
      extras,
      actionsSchema({ icon: false }),
      styleSchema(SENSOR_PARTS),
      {
        type: "expandable",
        name: "strings",
        title: "Texts",
        icon: "mdi:translate",
        schema: Object.entries(STRINGS).map(([key, label]) => ({ name: key, label, selector: { text: {} } })),
      },
    ]);
  }

  static getStubConfig(_hass: unknown, entities: string[] = []): Partial<SensorCardConfig> {
    const entity = entities.find((e) => e.startsWith("sensor.") && e.includes("temperature")) ?? entities.find((e) => e.startsWith("sensor."));
    return entity ? { entity } : {};
  }

  protected override normalizeConfig(config: SensorCardConfig): SensorCardConfig {
    // `trend: true` (and the others) is short for `{ show: true }`.
    for (const key of ["trend", "sparkline", "min_max"] as const) {
      const value = config[key] as unknown;
      if (typeof value === "boolean") (config as unknown as Record<string, unknown>)[key] = { show: value };
    }
    return config;
  }

  protected override watchedEntities(): string[] {
    const c = this.config!;
    return [...(c.entity ? [c.entity] : []), ...(c.secondary_entities ?? [])];
  }

  getCardSize(): number {
    return this.config?.sparkline?.show && this.config.sparkline.position !== "background" ? 2 : 1;
  }

  getGridOptions() {
    const under = this.config?.sparkline?.show && this.config.sparkline.position !== "background";
    return { columns: 6, rows: under ? "auto" : 1, min_columns: 3 };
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

  override connectedCallback(): void {
    super.connectedCallback();
    this.refresh = setInterval(() => void this.load(true), REFRESH_MS);
    if (this.loadedKey) void this.load(true);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.refresh);
    this.refresh = undefined;
  }

  /** Hours of history the extras need: the longer of the sparkline and the trend period; 0 for none. */
  private historyHours(): number {
    const c = this.config!;
    const spark = c.sparkline?.show ? (c.sparkline.hours ?? 24) : 0;
    const trend = c.trend?.show ? (c.trend.period ?? 1) : 0;
    return Math.max(spark, trend);
  }

  /** Fetches history and statistics for the extras, once per config and again every ten minutes. */
  private async load(force = false): Promise<void> {
    const c = this.config;
    const hass = this.hass;
    if (!c?.entity || !hass?.callWS) return;
    const hours = this.historyHours();
    const key = `${c.entity}|${hours}|${!!c.min_max?.show}`;
    if (!force && key === this.loadedKey) return;
    this.loadedKey = key;
    const entity = c.entity;
    const [history, minMax] = await Promise.all([
      hours > 0 ? fetchHistory(hass, entity, hours).catch(() => undefined) : undefined,
      c.min_max?.show ? fetchTodayMinMax(hass, entity).catch(() => undefined) : undefined,
    ]);
    if (this.config?.entity !== entity) return;
    this.history = history;
    this.minMax = minMax;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has("config") || (changed.has("hass") && !this.loadedKey)) void this.load();
    const c = this.config!;
    const value = numeric(this.stateObj());
    const color = thresholdColor(c.color_thresholds, value) ?? (c.color ? this.text(c.color) : undefined);
    if (color) this.style.setProperty("--tsr-value-color-auto", computeCssColor(color));
    else this.style.removeProperty("--tsr-value-color-auto");
    if (c.sparkline?.line_width) this.style.setProperty("--tsr-sparkline-width", `${c.sparkline.line_width}px`);
    else this.style.removeProperty("--tsr-sparkline-width");
  }

  /** The main value with unit: `decimals` and `unit` when set, else HA's own formatting. */
  private valueText(entity: HassEntity | undefined): string {
    const c = this.config!;
    if (!entity || isUnavailable(entity) || !this.hass) return "—";
    const n = Number(entity.state);
    const unit = c.unit ?? entity.attributes.unit_of_measurement;
    if (c.decimals !== undefined && Number.isFinite(n)) {
      const lang = this.hass.locale?.language ?? this.hass.language;
      const text = new Intl.NumberFormat(lang, { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals }).format(n);
      return unit ? `${text} ${unit}` : text;
    }
    if (c.unit !== undefined && Number.isFinite(n)) {
      const text = new Intl.NumberFormat(this.hass.locale?.language ?? this.hass.language, { maximumFractionDigits: 6 }).format(n);
      return c.unit ? `${text} ${c.unit}` : text;
    }
    return formatState(this.hass, entity);
  }

  /** A number as the main value would show it (for min and max). */
  private formatNumber(n: number): string {
    const c = this.config!;
    const entity = this.stateObj();
    const lang = this.hass?.locale?.language ?? this.hass?.language;
    const digits = c.decimals ?? entity?.attributes.display_precision ?? (Number.isInteger(n) ? 0 : 1);
    const text = new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
    const unit = c.unit ?? entity?.attributes.unit_of_measurement;
    return unit ? `${text} ${unit}` : text;
  }

  /** The sparkline SVG from the history plus the current value. */
  private renderSparkline(current: number) {
    const s = this.config!.sparkline!;
    const hours = s.hours ?? 24;
    const now = Date.now();
    const start = now - hours * 3_600_000;
    const points = [...(this.history ?? [])];
    if (Number.isFinite(current)) points.push({ t: now, v: current });
    const values = bucket(points, start, now, Math.min(96, Math.max(12, hours * 2)));
    if (values.length < 2) return nothing;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const line = linePath(values, SPARK_W, SPARK_H, min, max, 2);
    const position = s.position ?? "under";
    return html`<svg class="sparkline ${position}" viewBox="0 0 ${SPARK_W} ${SPARK_H}" preserveAspectRatio="none" aria-hidden="true">
      ${s.fill || position === "background" ? svg`<path class="area" d=${areaPath(line, SPARK_W, SPARK_H)}></path>` : nothing}
      ${svg`<path class="line" d=${line}></path>`}
    </svg>`;
  }

  protected override render() {
    const c = this.config!;
    const hass = this.hass;
    const entity = this.stateObj();
    const current = numeric(entity);
    const name = c.name !== undefined ? this.text(c.name) : entityName(entity);
    const icon = c.icon ? this.text(c.icon) : undefined;
    const showName = c.show_name !== false && !!name;
    const showIcon = c.show_icon !== false;
    const showValue = c.show_state !== false;
    const secondary = (c.secondary_entities ?? [])
      .map((id) => hass?.states[id])
      .filter((e): e is HassEntity => !!e && !isUnavailable(e))
      .map((e) => formatState(hass!, e))
      .join(" · ");
    const trend = c.trend?.show && this.history ? trendDirection(this.history, current, c.trend.period ?? 1, c.trend.threshold ?? 0.1) : undefined;
    let minMax = this.minMax;
    if (c.min_max?.show && Number.isFinite(current)) minMax = minMax ? { min: Math.min(minMax.min, current), max: Math.max(minMax.max, current) } : { min: current, max: current };
    const valueText = this.valueText(entity);
    const label = [name, valueText, secondary].filter(Boolean).join(", ");

    return html`${this.renderUserStyles()}
      <ha-card
        class=${showName ? "" : "no-name"}
        role="button"
        tabindex="0"
        aria-label=${label}
        ${gestures({ onAction: (kind) => this.act(this.cardActions(), kind), hasDoubleTap: () => TesseraElement.hasDoubleTap(this.cardActions()) })}
      >
        ${c.sparkline?.show && c.sparkline.position === "background" ? this.renderSparkline(current) : nothing}
        ${showIcon
          ? entity && !icon
            ? html`<ha-state-icon class="icon" .hass=${hass} .stateObj=${entity}></ha-state-icon>`
            : html`<ha-icon class="icon" .icon=${icon ?? "mdi:eye"}></ha-icon>`
          : nothing}
        ${showName ? html`<span class="name">${name}</span>` : nothing}
        <div class="line">
          ${showValue ? html`<span class="value">${valueText}</span>` : nothing}
          ${trend ? html`<ha-icon class="trend" .icon=${TREND_ICONS[trend]} title=${this.t(`trend_${trend}`)}></ha-icon>` : nothing}
          ${secondary ? html`<span class="secondary">${secondary}</span>` : nothing}
        </div>
        ${minMax && c.min_max?.show
          ? html`<div class="min-max">
              <span>${this.t("max", { value: this.formatNumber(minMax.max) })}</span>
              <span>${this.t("min", { value: this.formatNumber(minMax.min) })}</span>
            </div>`
          : nothing}
        ${c.sparkline?.show && c.sparkline.position !== "background" ? this.renderSparkline(current) : nothing}
      </ha-card>`;
  }
}
