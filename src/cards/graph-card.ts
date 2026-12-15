// The graph card `tessera-graph-card`: history of one or more entities as a line or bar chart, with header, bands and grid lines.
import { css, html, nothing, svg, type PropertyValues, type SVGTemplateResult, type TemplateResult } from "lit";
import { state } from "lit/decorators.js";
import { TesseraElement } from "../shared/base";
import { aggregate, bucketBy, bucketEdges, pathThrough, thresholdColor, type AggregateFunc } from "../shared/chart";
import { computeCssColor, isUnavailable } from "../shared/colors";
import { checkConditions } from "../shared/conditions";
import { actionsSchema, configForm, styleSchema, type ConfigForm, type Schema } from "../shared/editor";
import { entityName, relativeTime } from "../shared/entity";
import { gestures } from "../shared/gestures";
import { fetchHistory, fetchStatistics, type Point } from "../shared/history";
import { partStyles, type PartDefinition } from "../shared/style";
import type { BaseCardConfig, Condition, HassEntity } from "../shared/types";

/** One series. */
export interface GraphEntityConfig {
  entity: string;
  name?: string;
  color?: string;
  attribute?: string;
  unit?: string;
  show_line?: boolean;
  show_fill?: boolean;
  show_points?: boolean;
  show_legend?: boolean;
  y_axis?: "primary" | "secondary";
  smoothing?: boolean;
  /** Draw this entity's current value as a flat line instead of its history. */
  fixed_value?: boolean;
}

/** A shaded range, for example a target range. */
export interface BandConfig {
  name?: string;
  from: number;
  to: number;
  color?: string;
  opacity?: number;
  show_edges?: boolean;
  show_labels?: boolean;
}

/** Extra lines every `interval` between two limits. */
export interface GridLinesConfig {
  show?: boolean;
  interval?: number;
  from?: number | string;
  to?: number | string;
  style?: "dotted" | "dashed" | "solid";
  color?: string;
  opacity?: number;
  width?: number;
  show_labels?: boolean;
}

/** A header status tag: the first entry whose test matches the current value is shown. */
export interface StatusConfig {
  label: string;
  color?: string;
  above?: number;
  below?: number;
  state?: string;
  conditions?: Condition[];
}

type Bound = number | string | undefined;

/** Config of `tessera-graph-card`. */
export interface GraphCardConfig extends BaseCardConfig {
  entities?: (string | GraphEntityConfig)[];
  hours_to_show?: number;
  points_per_hour?: number;
  aggregate_func?: AggregateFunc;
  group_by?: "interval" | "hour" | "date";
  source?: "history" | "statistics";
  period?: "5minute" | "hour" | "day" | "week" | "month";
  update_interval?: number;
  chart_type?: "line" | "bar";
  line_width?: number;
  fill?: "gradient" | "solid" | "none";
  smoothing?: boolean;
  points?: "always" | "hover" | "last" | "none";
  height?: number;
  lower_bound?: Bound;
  upper_bound?: Bound;
  lower_bound_secondary?: Bound;
  upper_bound_secondary?: Bound;
  show_labels?: boolean;
  show_labels_secondary?: boolean;
  show_x_axis?: boolean;
  x_axis_labels?: boolean;
  color_thresholds?: { value: number; color: string }[];
  color_thresholds_transition?: "smooth" | "hard";
  color_mode?: "state" | "value" | "fixed";
  bands?: BandConfig[];
  grid_lines?: GridLinesConfig;
  show_extrema?: boolean;
  show_average?: boolean;
  show_legend?: boolean;
  state_map?: { value: string; label?: string }[];
  decimals?: number;
  unit?: string;
  status?: StatusConfig[];
}

// Primary first; HA's default info colour is nearly its primary blue, so the warning colour comes second.
const PALETTE = ["var(--primary-color)", "var(--warning-color)", "var(--info-color)", "var(--success-color)", "var(--error-color)", "var(--accent-color)"];
const STRINGS = { x_start: "{hours} h ago", x_end: "Now", min: "Min", max: "Max", average: "Average" };
const PAD_X = 8;
const PAD_TOP = 10;
const PAD_BOTTOM_LABELS = 22;
const STATUS_COLOR = "var(--tsr-status-color-auto, var(--success-color))";

/** Style parts of the graph card. */
export const GRAPH_PARTS: readonly PartDefinition[] = [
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
  { name: "icon", selector: ".header .icon", label: "Icon", fallback: { color: "var(--tsr-value-color-auto, var(--primary-color))", icon_size: "22px" } },
  { name: "name", selector: ".header .name", label: "Name", fallback: { color: "var(--primary-text-color)", font_size: "var(--ha-font-size-l, 18px)", font_weight: "800" } },
  { name: "meta", selector: ".header .meta", label: "Header meta", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-m, 14px)" } },
  { name: "value", selector: ".value", label: "Current value", fallback: { color: "var(--tsr-value-color-auto, var(--primary-text-color))", font_size: "40px", font_weight: "800" } },
  { name: "unit", selector: ".unit", label: "Unit", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-m, 15px)" } },
  {
    name: "status",
    selector: ".status",
    label: "Status tag",
    fallback: { background_color: STATUS_COLOR, background_opacity: "22%", color: STATUS_COLOR, font_size: "var(--ha-font-size-m, 14px)", font_weight: "800", border_radius: "999px" },
  },
  { name: "extrema", selector: ".extrema", label: "Min, max and average", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-s, 13px)" } },
  { name: "chart", selector: ".chart", label: "Chart labels", fallback: { color: "var(--secondary-text-color)", font_size: "12px", font_weight: "600" } },
  { name: "legend", selector: ".legend", label: "Legend", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-s, 13px)" } },
  {
    name: "tooltip",
    selector: ".tooltip",
    label: "Tooltip",
    fallback: {
      background_color: "var(--ha-card-background, var(--card-background-color))",
      color: "var(--primary-text-color)",
      border_radius: "8px",
      box_shadow: "0 2px 10px rgba(0, 0, 0, 0.25)",
      font_size: "var(--ha-font-size-s, 12px)",
    },
  },
];

/** A series as drawn. */
interface Series {
  cfg: GraphEntityConfig;
  entity?: HassEntity;
  color: string;
  values: (number | undefined)[];
  axis: "primary" | "secondary";
}

/** Resolves a bound: a number is fixed, `~n` is soft (the data may go past it), missing follows the data. */
export function resolveBounds(lower: Bound, upper: Bound, dataMin: number, dataMax: number): { min: number; max: number } {
  const soft = (b: Bound) => typeof b === "string" && b.trim().startsWith("~");
  const num = (b: Bound) => (typeof b === "number" ? b : typeof b === "string" ? Number(b.replace("~", "")) : NaN);
  let min = Number.isFinite(dataMin) ? dataMin : 0;
  let max = Number.isFinite(dataMax) ? dataMax : 1;
  const lo = num(lower);
  const hi = num(upper);
  if (Number.isFinite(lo)) min = soft(lower) ? Math.min(min, lo) : lo;
  if (Number.isFinite(hi)) max = soft(upper) ? Math.max(max, hi) : hi;
  if (max <= min) {
    const pad = Math.abs(min) * 0.1 || 1;
    return { min: min - pad, max: max + pad };
  }
  return { min, max };
}

/** The status entry that matches a value (and the entity, for `state` and `conditions`). */
export function matchStatus(list: StatusConfig[] | undefined, value: number, entity: HassEntity | undefined, check: (c: Condition[]) => boolean): StatusConfig | undefined {
  return list?.find((s) => {
    if (s.above !== undefined && !(value > s.above)) return false;
    if (s.below !== undefined && !(value < s.below)) return false;
    if (s.state !== undefined && entity?.state !== s.state) return false;
    if (s.conditions && !check(s.conditions)) return false;
    return true;
  });
}

/**
 * The history of one or more entities as a line or bar chart: mini-graph-card's options (bounds, aggregation,
 * fill, points, colour thresholds, two y axes, legend, extrema) plus shaded bands, dotted grid lines, a dot on the
 * last value, start and end labels and colouring the whole line by the current state. A header shows the big
 * current value with a status tag; hover or touch shows values and times.
 */
export class TesseraGraphCard extends TesseraElement<GraphCardConfig> {
  protected static override readonly defaultStrings: Record<string, string> = STRINGS;

  @state() private data: Record<string, Point[]> = {};
  @state() private width = 0;
  @state() private hover?: number;
  private loadedKey?: string;
  private refresh?: ReturnType<typeof setInterval>;
  private resize?: ResizeObserver;
  private readonly gradientId = `g${Math.random().toString(36).slice(2, 8)}`;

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
      .header {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 40px;
        margin: 0 2px;
        cursor: pointer;
      }
      .header .name {
        flex: 1 1 auto;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .reading {
        display: flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 10px;
        margin: 0 2px;
      }
      .value {
        letter-spacing: -0.03em;
        line-height: 1;
      }
      .status {
        padding: 4px 12px;
        align-self: center;
      }
      .extrema {
        display: flex;
        gap: 12px;
        margin-left: auto;
        font-variant-numeric: tabular-nums;
      }
      .plot {
        position: relative;
        touch-action: pan-y;
      }
      .chart {
        display: block;
        width: 100%;
        overflow: visible;
      }
      .chart text {
        fill: currentColor;
        font: inherit;
      }
      .line {
        fill: none;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .tooltip {
        position: absolute;
        top: 0;
        pointer-events: none;
        padding: 6px 8px;
        white-space: nowrap;
        transform: translateX(-50%);
        display: grid;
        gap: 2px;
        z-index: 2;
      }
      .tooltip .time {
        color: var(--secondary-text-color);
      }
      .legend {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 14px;
        margin: 0 2px;
      }
      .legend span {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .legend i {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: var(--c);
      }
      .legend b {
        color: var(--primary-text-color);
        font-weight: 700;
      }
    `,
    partStyles("graph-card", GRAPH_PARTS),
  ];

  static getConfigForm(): ConfigForm {
    const select = (options: [string, string][]) => ({ select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } });
    const group = (title: string, icon: string, schema: Schema[]): Schema => ({ type: "expandable", name: "", flatten: true, title, icon, schema: [{ type: "grid", name: "", schema }] });
    const bound = { text: {} };
    return configForm([
      {
        name: "entities",
        selector: {
          object: {
            multiple: true,
            reorder: true,
            label_field: "name",
            description_field: "entity",
            fields: {
              entity: { label: "Entity", required: true, selector: { entity: {} } },
              name: { label: "Name", selector: { text: {} } },
              color: { label: "Colour", selector: { ui_color: {} } },
              attribute: { label: "Attribute instead of state", selector: { text: {} } },
              unit: { label: "Unit", selector: { text: {} } },
              y_axis: { label: "Y axis", selector: select([["primary", "Primary"], ["secondary", "Secondary"]]) },
              show_line: { label: "Line", selector: { boolean: {} } },
              show_fill: { label: "Fill", selector: { boolean: {} } },
              show_points: { label: "Points", selector: { boolean: {} } },
              show_legend: { label: "In legend", selector: { boolean: {} } },
              smoothing: { label: "Smooth", selector: { boolean: {} } },
              fixed_value: { label: "Current value as a flat line", selector: { boolean: {} } },
            },
          },
        },
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { template: {} } },
          { name: "icon", selector: { icon: {} } },
        ],
      },
      group("Header", "mdi:page-layout-header", [
        { name: "show_name", selector: { boolean: {} }, default: true },
        { name: "show_icon", selector: { boolean: {} }, default: true },
        { name: "show_state", selector: { boolean: {} }, default: true },
        { name: "show_extrema", selector: { boolean: {} } },
        { name: "show_average", selector: { boolean: {} } },
        { name: "show_legend", selector: { boolean: {} } },
        { name: "decimals", selector: { number: { min: 0, max: 6, mode: "box" } } },
        { name: "unit", selector: { text: {} } },
      ]),
      group("Data", "mdi:database-clock-outline", [
        { name: "hours_to_show", selector: { number: { min: 1, max: 8760, mode: "box", unit_of_measurement: "h" } } },
        { name: "points_per_hour", selector: { number: { min: 0.01, max: 60, step: "any", mode: "box" } } },
        { name: "aggregate_func", selector: select([["avg", "Average"], ["min", "Minimum"], ["max", "Maximum"], ["first", "First"], ["last", "Last"], ["sum", "Sum"], ["delta", "Change"]]) },
        { name: "group_by", selector: select([["interval", "Interval"], ["hour", "Hour"], ["date", "Day"]]) },
        { name: "source", selector: select([["history", "History"], ["statistics", "Long-term statistics"]]) },
        { name: "period", selector: select([["5minute", "5 minutes"], ["hour", "Hour"], ["day", "Day"], ["week", "Week"], ["month", "Month"]]) },
        { name: "update_interval", selector: { number: { min: 10, max: 86400, mode: "box", unit_of_measurement: "s" } } },
      ]),
      group("Chart", "mdi:chart-bell-curve-cumulative", [
        { name: "chart_type", selector: select([["line", "Line"], ["bar", "Bars"]]) },
        { name: "line_width", selector: { number: { min: 1, max: 10, step: 0.5, mode: "box", unit_of_measurement: "px" } } },
        { name: "fill", selector: select([["gradient", "Gradient"], ["solid", "Solid"], ["none", "None"]]) },
        { name: "points", selector: select([["none", "None"], ["last", "Last value"], ["hover", "On hover"], ["always", "Always"]]) },
        { name: "smoothing", selector: { boolean: {} } },
        { name: "height", selector: { number: { min: 40, max: 600, mode: "box", unit_of_measurement: "px" } } },
      ]),
      group("Axes", "mdi:axis-arrow", [
        { name: "lower_bound", label: "Lower bound (~ for soft)", selector: bound },
        { name: "upper_bound", label: "Upper bound (~ for soft)", selector: bound },
        { name: "lower_bound_secondary", selector: bound },
        { name: "upper_bound_secondary", selector: bound },
        { name: "show_labels", selector: { boolean: {} } },
        { name: "show_labels_secondary", selector: { boolean: {} } },
        { name: "show_x_axis", selector: { boolean: {} } },
        { name: "x_axis_labels", label: "Start and end labels", selector: { boolean: {} } },
      ]),
      {
        type: "expandable",
        name: "",
        flatten: true,
        title: "Colour, bands and grid lines",
        icon: "mdi:palette-outline",
        schema: [
          { name: "color_mode", selector: select([["fixed", "One colour"], ["state", "By current value"], ["value", "By value along the line"]]) },
          { name: "color_thresholds_transition", selector: select([["smooth", "Smooth"], ["hard", "Hard"]]) },
          {
            name: "color_thresholds",
            selector: {
              object: {
                multiple: true,
                label_field: "value",
                fields: { value: { label: "From value", required: true, selector: { number: { mode: "box", step: "any" } } }, color: { label: "Colour", required: true, selector: { ui_color: {} } } },
              },
            },
          },
          {
            name: "bands",
            selector: {
              object: {
                multiple: true,
                label_field: "name",
                fields: {
                  name: { label: "Name", selector: { text: {} } },
                  from: { label: "From", required: true, selector: { number: { mode: "box", step: "any" } } },
                  to: { label: "To", required: true, selector: { number: { mode: "box", step: "any" } } },
                  color: { label: "Colour", selector: { ui_color: {} } },
                  opacity: { label: "Opacity (%)", selector: { number: { min: 0, max: 100, mode: "slider" } } },
                  show_edges: { label: "Dashed edges", selector: { boolean: {} } },
                  show_labels: { label: "Edge values", selector: { boolean: {} } },
                },
              },
            },
          },
          {
            type: "expandable",
            name: "grid_lines",
            title: "Grid lines",
            schema: [
              {
                type: "grid",
                name: "",
                schema: [
                  { name: "show", selector: { boolean: {} } },
                  { name: "interval", selector: { number: { min: 0, step: "any", mode: "box" } } },
                  { name: "from", label: "From (number, lower_bound or band:name)", selector: { text: {} } },
                  { name: "to", label: "To (number, upper_bound or band:name)", selector: { text: {} } },
                  { name: "style", selector: select([["dotted", "Dotted"], ["dashed", "Dashed"], ["solid", "Solid"]]) },
                  { name: "color", selector: { ui_color: {} } },
                  { name: "opacity", selector: { number: { min: 0, max: 100, mode: "slider" } } },
                  { name: "width", selector: { number: { min: 0.5, max: 5, step: 0.5, mode: "box" } } },
                  { name: "show_labels", selector: { boolean: {} } },
                ],
              },
            ],
          },
        ],
      },
      {
        type: "expandable",
        name: "",
        flatten: true,
        title: "Status and state labels",
        icon: "mdi:tag-outline",
        schema: [
          {
            name: "status",
            selector: {
              object: {
                multiple: true,
                reorder: true,
                label_field: "label",
                fields: {
                  label: { label: "Label (template allowed)", required: true, selector: { template: {} } },
                  color: { label: "Colour", selector: { ui_color: {} } },
                  above: { label: "Above", selector: { number: { mode: "box", step: "any" } } },
                  below: { label: "Below", selector: { number: { mode: "box", step: "any" } } },
                  state: { label: "State", selector: { text: {} } },
                  conditions: { label: "Conditions", selector: { object: {} } },
                },
              },
            },
          },
          {
            name: "state_map",
            selector: { object: { multiple: true, label_field: "value", fields: { value: { label: "State", required: true, selector: { text: {} } }, label: { label: "Label", selector: { text: {} } } } } },
          },
        ],
      },
      actionsSchema({ icon: false }),
      styleSchema(GRAPH_PARTS),
      {
        type: "expandable",
        name: "strings",
        title: "Texts",
        icon: "mdi:translate",
        schema: Object.entries(STRINGS).map(([key, label]) => ({ name: key, label, selector: { text: {} } })),
      },
    ]);
  }

  static getStubConfig(_hass: unknown, entities: string[] = []): Partial<GraphCardConfig> {
    const entity = entities.find((e) => e.startsWith("sensor.") && e.includes("temperature")) ?? entities.find((e) => e.startsWith("sensor."));
    return { entities: entity ? [entity] : [] };
  }

  /** The series configs, strings turned into objects. */
  private entityConfigs(): GraphEntityConfig[] {
    return (this.config?.entities ?? []).map((e) => (typeof e === "string" ? { entity: e } : e));
  }

  protected override watchedEntities(): string[] {
    return this.entityConfigs().map((e) => e.entity);
  }

  getCardSize(): number {
    return 4;
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  protected override cardActions() {
    const c = this.config!;
    const first = this.entityConfigs()[0]?.entity;
    return {
      entity: first,
      tap_action: c.tap_action ?? (first ? { action: "more-info" as const } : undefined),
      hold_action: c.hold_action ?? (first ? { action: "more-info" as const } : undefined),
      double_tap_action: c.double_tap_action,
    };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.refresh = setInterval(() => void this.load(true), (this.config?.update_interval ?? 600) * 1000);
    if (this.loadedKey) void this.load(true);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.refresh);
    this.refresh = undefined;
    this.resize?.disconnect();
    this.resize = undefined;
  }

  protected override firstUpdated(): void {
    if (typeof ResizeObserver === "undefined") return;
    this.resize = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      if (w && w !== this.width) this.width = w;
    });
    const plot = this.renderRoot.querySelector(".plot");
    if (plot) this.resize.observe(plot);
  }

  /** Maps a state to a number through `state_map` (its index), else parses it. */
  private toNumber = (state: string): number => {
    const map = this.config?.state_map;
    if (map?.length) {
      const i = map.findIndex((m) => m.value === state);
      return i >= 0 ? i : NaN;
    }
    return Number(state);
  };

  /** Fetches every series once per config and again every `update_interval` seconds. */
  private async load(force = false): Promise<void> {
    const c = this.config;
    const hass = this.hass;
    if (!c || !hass?.callWS) return;
    const series = this.entityConfigs().filter((e) => !e.fixed_value);
    const hours = c.hours_to_show ?? 24;
    const key = JSON.stringify([series.map((s) => [s.entity, s.attribute]), hours, c.source, c.period, c.aggregate_func, c.state_map]);
    if (!force && key === this.loadedKey) return;
    this.loadedKey = key;
    const results = await Promise.all(
      series.map(async (s) => {
        try {
          if (c.source === "statistics") {
            const type = c.aggregate_func === "min" ? "min" : c.aggregate_func === "max" ? "max" : c.aggregate_func === "sum" ? "sum" : "mean";
            return [s.entity, await fetchStatistics(hass, s.entity, hours, c.period ?? "hour", type)] as const;
          }
          return [s.entity, await fetchHistory(hass, s.entity, hours, { attribute: s.attribute, toNumber: this.toNumber })] as const;
        } catch {
          return [s.entity, []] as const;
        }
      }),
    );
    if (this.loadedKey !== key) return;
    this.data = Object.fromEntries(results);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has("config") || (changed.has("hass") && !this.loadedKey)) void this.load();
    if (changed.has("config")) {
      clearInterval(this.refresh);
      this.refresh = setInterval(() => void this.load(true), (this.config?.update_interval ?? 600) * 1000);
    }
  }

  /** The current number of a series (state, attribute or mapped state). */
  private current(s: GraphEntityConfig, entity: HassEntity | undefined): number {
    if (!entity || isUnavailable(entity)) return NaN;
    return s.attribute ? Number(entity.attributes[s.attribute]) : this.toNumber(entity.state);
  }

  /** Every series bucketed over the time window, with its colour and axis. */
  private series(edges: number[]): Series[] {
    const c = this.config!;
    const func = c.aggregate_func ?? "avg";
    return this.entityConfigs().map((cfg, i) => {
      const entity = this.hass?.states[cfg.entity];
      const now = this.current(cfg, entity);
      const color = cfg.color ? computeCssColor(cfg.color) : PALETTE[i % PALETTE.length];
      if (cfg.fixed_value) return { cfg, entity, color, values: edges.slice(1).map(() => (Number.isFinite(now) ? now : undefined)), axis: cfg.y_axis ?? "primary" };
      const points = [...(this.data[cfg.entity] ?? [])];
      // The live state continues the line to now between fetches.
      if (Number.isFinite(now) && c.source !== "statistics") points.push({ t: edges[edges.length - 1] - 1, v: now });
      return { cfg, entity, color, values: bucketBy(points, edges, func), axis: cfg.y_axis ?? "primary" };
    });
  }

  /** A number formatted like the header value. */
  private format(value: number, unit?: string): string {
    const lang = this.hass?.locale?.language ?? this.hass?.language;
    const d = this.config?.decimals;
    const text = new Intl.NumberFormat(lang, d === undefined ? { maximumFractionDigits: 2 } : { minimumFractionDigits: d, maximumFractionDigits: d }).format(value);
    return unit ? `${text} ${unit}` : text;
  }

  /** A chart label: as few decimals as the number needs ("10", "3.9"). */
  private label(value: number): string {
    const lang = this.hass?.locale?.language ?? this.hass?.language;
    return new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(value);
  }

  /** The value of a grid line limit: a number, `lower_bound`/`upper_bound`, or a band edge `band:name`. */
  private limit(spec: number | string | undefined, fallback: number, which: "from" | "to"): number {
    if (typeof spec === "number") return spec;
    if (typeof spec === "string" && spec.startsWith("band:")) {
      const band = this.config!.bands?.find((b) => b.name === spec.slice(5));
      if (band) return which === "from" ? Math.min(band.from, band.to) : Math.max(band.from, band.to);
    }
    const n = Number(spec);
    return typeof spec === "string" && spec !== "" && Number.isFinite(n) ? n : fallback;
  }

  /** The line colour of one series: by current value (`state`), a gradient by value, or its own colour. */
  private lineColor(s: Series, mode: string): string {
    const c = this.config!;
    if (mode === "state" && c.color_thresholds?.length) {
      return computeCssColor(thresholdColor(c.color_thresholds, this.current(s.cfg, s.entity)) ?? s.color);
    }
    if (mode === "value" && c.color_thresholds?.length) return `url(#${this.gradientId}-v)`;
    return s.color;
  }

  /** The gradient stops of `color_mode: value`, top (max) to bottom (min). */
  private valueGradient(min: number, max: number, top: number, bottom: number): SVGTemplateResult {
    const c = this.config!;
    const sorted = [...(c.color_thresholds ?? [])].sort((a, b) => a.value - b.value);
    const offset = (v: number) => Math.min(1, Math.max(0, (max - v) / (max - min || 1)));
    const stops: SVGTemplateResult[] = [];
    const hard = c.color_thresholds_transition === "hard";
    // Walk from the top (highest threshold) down.
    const desc = [...sorted].reverse();
    desc.forEach((t, i) => {
      const color = computeCssColor(t.color);
      const start = i === 0 ? 0 : offset(desc[i - 1].value);
      const end = offset(t.value);
      if (hard) {
        stops.push(svg`<stop offset=${start} stop-color=${color}></stop>`, svg`<stop offset=${end} stop-color=${color}></stop>`);
      } else stops.push(svg`<stop offset=${(start + end) / 2} stop-color=${color}></stop>`);
    });
    const lowest = sorted[0] ? computeCssColor(sorted[0].color) : "currentColor";
    stops.push(svg`<stop offset="1" stop-color=${lowest}></stop>`);
    return svg`<linearGradient id="${this.gradientId}-v" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1=${top} y2=${bottom}>${stops}</linearGradient>`;
  }

  /** The chart SVG. */
  private renderChart(edges: number[], series: Series[]): TemplateResult {
    const c = this.config!;
    const w = Math.max(this.width, 100);
    const h = c.height ?? 150;
    const bottomPad = c.x_axis_labels ? PAD_BOTTOM_LABELS : 6;
    const plotBottom = h - bottomPad;
    const n = edges.length - 1;
    const x = (i: number) => (n <= 1 ? PAD_X : PAD_X + (i / (n - 1)) * (w - PAD_X * 2));
    const range = (axis: "primary" | "secondary") => {
      const vals = series.filter((s) => s.axis === axis).flatMap((s) => s.values.filter((v): v is number => v !== undefined));
      const [lo, hi] = axis === "primary" ? [c.lower_bound, c.upper_bound] : [c.lower_bound_secondary, c.upper_bound_secondary];
      let dataMin = vals.length ? Math.min(...vals) : NaN;
      let dataMax = vals.length ? Math.max(...vals) : NaN;
      // Bars grow from zero unless a bound says otherwise.
      if (c.chart_type === "bar" && vals.length) {
        dataMin = Math.min(dataMin, 0);
        dataMax = Math.max(dataMax, 0);
      }
      return resolveBounds(lo, hi, dataMin, dataMax);
    };
    const primary = range("primary");
    const secondary = range("secondary");
    const yOf = (axis: "primary" | "secondary") => {
      const r = axis === "primary" ? primary : secondary;
      return (v: number) => PAD_TOP + ((r.max - v) / (r.max - r.min)) * (plotBottom - PAD_TOP);
    };
    const y = yOf("primary");
    const mode = c.color_mode ?? (c.color_thresholds?.length ? "value" : "fixed");
    const lineWidth = c.line_width ?? 3;
    // One series gets a gradient fill by default; several would cover each other.
    const fill = c.fill ?? (series.length > 1 ? "none" : "gradient");
    const points = c.points ?? "none";
    const parts: SVGTemplateResult[] = [];
    const defs: SVGTemplateResult[] = [];
    if (mode === "value" && c.color_thresholds?.length) defs.push(this.valueGradient(primary.min, primary.max, y(primary.max), y(primary.min)));

    // Bands and their edges.
    const bandEdges = new Set<number>();
    for (const b of c.bands ?? []) {
      const lo = Math.min(b.from, b.to);
      const hi = Math.max(b.from, b.to);
      const color = b.color ? computeCssColor(b.color) : "var(--success-color)";
      const top = Math.max(PAD_TOP, y(hi));
      const bottom = Math.min(plotBottom, y(lo));
      if (bottom > top) parts.push(svg`<rect x="0" y=${top} width=${w} height=${bottom - top} fill=${color} opacity=${(b.opacity ?? 8) / 100}></rect>`);
      if (b.show_edges !== false) {
        for (const v of [hi, lo]) {
          bandEdges.add(v);
          parts.push(svg`<line x1="0" x2=${w} y1=${y(v)} y2=${y(v)} stroke=${color} stroke-dasharray="3 5" opacity="0.5"></line>`);
        }
      }
      if (b.show_labels !== false) {
        parts.push(svg`<text x=${w - 4} y=${y(hi) - 5} text-anchor="end">${this.label(hi)}</text>`);
        parts.push(svg`<text x=${w - 4} y=${y(lo) + 15} text-anchor="end">${this.label(lo)}</text>`);
      }
    }

    // Grid lines every interval between the limits.
    const g = c.grid_lines;
    if (g?.show && g.interval && g.interval > 0) {
      const from = this.limit(g.from, primary.min, "from");
      const to = this.limit(g.to, primary.max, "to");
      const dash = g.style === "solid" ? "" : g.style === "dashed" ? "6 4" : "1 4";
      const color = g.color ? computeCssColor(g.color) : "var(--divider-color)";
      for (let v = from, i = 0; v <= to + 1e-9 && i < 200; v = from + ++i * g.interval) {
        const value = Number(v.toFixed(6));
        if (bandEdges.has(value) || value < primary.min || value > primary.max) continue;
        parts.push(
          svg`<line x1="0" x2=${w} y1=${y(value)} y2=${y(value)} stroke=${color} stroke-width=${g.width ?? 1} stroke-dasharray=${dash} stroke-linecap="round" opacity=${(g.opacity ?? 50) / 100}></line>`,
        );
        if (g.show_labels) parts.push(svg`<text x=${w - 4} y=${y(value) - 4} text-anchor="end">${this.label(value)}</text>`);
      }
    }

    if (c.show_x_axis) parts.push(svg`<line x1="0" x2=${w} y1=${plotBottom} y2=${plotBottom} stroke="var(--divider-color)"></line>`);

    // Series.
    const barSlot = (w - PAD_X * 2) / Math.max(1, n);
    const visible = series.filter((s) => s.cfg.show_line !== false || c.chart_type === "bar");
    visible.forEach((s, si) => {
      const ys = yOf(s.axis);
      const r = s.axis === "primary" ? primary : secondary;
      const color = this.lineColor(s, mode);
      const pts: [number, number][] = [];
      s.values.forEach((v, i) => {
        if (v !== undefined) pts.push([x(i), ys(Math.min(r.max, Math.max(r.min, v)))]);
      });
      if (!pts.length) return;
      if (c.chart_type === "bar") {
        const bw = Math.max(1, (barSlot * 0.8) / visible.length);
        const base = ys(Math.max(r.min, Math.min(r.max, 0 >= r.min && 0 <= r.max ? 0 : r.min)));
        s.values.forEach((v, i) => {
          if (v === undefined) return;
          const left = PAD_X + i * barSlot + barSlot * 0.1 + si * bw;
          const top = ys(Math.min(r.max, Math.max(r.min, v)));
          parts.push(svg`<rect x=${left} y=${Math.min(top, base)} width=${bw} height=${Math.max(1, Math.abs(base - top))} rx="2" fill=${color}></rect>`);
        });
        return;
      }
      const smooth = s.cfg.smoothing ?? c.smoothing ?? true;
      const d = pathThrough(pts, smooth);
      if (fill !== "none" && s.cfg.show_fill !== false) {
        const fillId = `${this.gradientId}-f${si}`;
        defs.push(
          svg`<linearGradient id=${fillId} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color=${mode === "value" ? "var(--primary-color)" : color} stop-opacity=${fill === "solid" ? 0.2 : 0.35}></stop><stop offset="1" stop-color=${mode === "value" ? "var(--primary-color)" : color} stop-opacity=${fill === "solid" ? 0.2 : 0}></stop></linearGradient>`,
        );
        const area = `${d}L${pts[pts.length - 1][0]},${plotBottom}L${pts[0][0]},${plotBottom}Z`;
        parts.push(svg`<path d=${area} fill="url(#${fillId})" stroke="none"></path>`);
      }
      if (s.cfg.show_line !== false) parts.push(svg`<path class="line" d=${d} stroke=${color} stroke-width=${lineWidth}></path>`);
      const showPoints = s.cfg.show_points ?? points === "always";
      if (showPoints) for (const [px, py] of pts) parts.push(svg`<circle cx=${px} cy=${py} r=${lineWidth} fill=${color}></circle>`);
      else if (points === "last") {
        const [lx, ly] = pts[pts.length - 1];
        parts.push(svg`<circle cx=${lx} cy=${ly} r=${lineWidth + 2} fill=${mode === "value" ? this.lineColor(s, "state") : color}></circle>`);
      }
    });

    // Hover marker.
    if (this.hover !== undefined && n > 0) {
      const hx = x(this.hover);
      parts.push(svg`<line x1=${hx} x2=${hx} y1=${PAD_TOP} y2=${plotBottom} stroke="var(--divider-color)"></line>`);
      for (const s of visible) {
        const v = s.values[this.hover];
        if (v !== undefined && c.chart_type !== "bar") parts.push(svg`<circle cx=${hx} cy=${yOf(s.axis)(v)} r="4" fill=${s.color} stroke="var(--card-background-color, #fff)" stroke-width="2"></circle>`);
      }
    }

    // Axis labels.
    if (c.show_labels) {
      parts.push(svg`<text x="2" y=${PAD_TOP + 4}>${this.label(primary.max)}</text>`);
      parts.push(svg`<text x="2" y=${plotBottom - 2}>${this.label(primary.min)}</text>`);
    }
    if (c.show_labels_secondary && series.some((s) => s.axis === "secondary")) {
      parts.push(svg`<text x=${w - 2} y=${PAD_TOP + 4} text-anchor="end">${this.label(secondary.max)}</text>`);
      parts.push(svg`<text x=${w - 2} y=${plotBottom - 2} text-anchor="end">${this.label(secondary.min)}</text>`);
    }
    if (c.x_axis_labels) {
      parts.push(svg`<text x="4" y=${h - 4}>${this.t("x_start", { hours: c.hours_to_show ?? 24 })}</text>`);
      parts.push(svg`<text x=${w - 4} y=${h - 4} text-anchor="end">${this.t("x_end")}</text>`);
    }

    const hover = this.hover;
    const tooltip =
      hover !== undefined
        ? html`<div class="tooltip" style="left:${Math.min(Math.max(x(hover), 60), w - 60)}px">
            <span class="time">${this.formatTime(edges[hover], edges[hover + 1])}</span>
            ${visible.map((s) => {
              const v = s.values[hover];
              return v === undefined ? nothing : html`<span>${this.seriesName(s)}: <b>${this.format(v, this.unitOf(s))}</b></span>`;
            })}
          </div>`
        : nothing;

    return html`<div class="plot" @pointermove=${(e: PointerEvent) => this.onHover(e, n)} @pointerleave=${() => (this.hover = undefined)} @pointercancel=${() => (this.hover = undefined)}>
      <svg class="chart" viewBox="0 0 ${w} ${h}" height=${h} role="img" aria-label=${this.seriesName(series[0])}>
        <defs>${defs}</defs>${parts}
      </svg>
      ${tooltip}
    </div>`;
  }

  /** Picks the bucket under the pointer for the tooltip. */
  private onHover(e: PointerEvent, n: number): void {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (!rect.width || n < 1) return;
    const f = (e.clientX - rect.left - PAD_X) / Math.max(1, rect.width - PAD_X * 2);
    this.hover = Math.min(n - 1, Math.max(0, Math.round(f * (n - 1))));
  }

  /** A bucket's time span in the user's language. */
  private formatTime(start: number, end: number): string {
    const lang = this.hass?.locale?.language ?? this.hass?.language;
    const span = end - start;
    const opts: Intl.DateTimeFormatOptions = span >= 86_400_000 ? { weekday: "short", day: "numeric", month: "short" } : { hour: "2-digit", minute: "2-digit" };
    return new Intl.DateTimeFormat(lang, opts).format(new Date(start + span / 2));
  }

  /** A series' display name. */
  private seriesName(s: Series | undefined): string {
    if (!s) return "";
    return s.cfg.name !== undefined ? this.text(s.cfg.name) : entityName(s.entity) || s.cfg.entity;
  }

  /** A series' unit. */
  private unitOf(s: Series | undefined): string {
    if (!s) return "";
    return s.cfg.unit ?? this.config?.unit ?? (s.cfg.attribute ? "" : (s.entity?.attributes.unit_of_measurement ?? ""));
  }

  protected override render() {
    const c = this.config!;
    const hours = c.hours_to_show ?? 24;
    const end = Date.now();
    const edges = bucketEdges(end - hours * 3_600_000, end, c.group_by ?? "interval", c.points_per_hour ?? 2);
    const series = this.series(edges);
    const first = series[0];
    const value = first ? this.current(first.cfg, first.entity) : NaN;
    const unit = this.unitOf(first);
    const mapLabel = c.state_map?.find((m) => m.value === first?.entity?.state)?.label;
    const valueText = mapLabel ?? (Number.isFinite(value) ? this.format(value) : "—");
    const valueColor = thresholdColor(c.color_thresholds, value);
    const status = matchStatus(c.status, value, first?.entity, (cond) => (this.hass ? checkConditions(this.hass, cond) : false));
    const statusColor = status?.color ? computeCssColor(status.color) : valueColor ? computeCssColor(valueColor) : undefined;
    if (valueColor) this.style.setProperty("--tsr-value-color-auto", computeCssColor(valueColor));
    else this.style.removeProperty("--tsr-value-color-auto");
    if (statusColor) this.style.setProperty("--tsr-status-color-auto", statusColor);
    else this.style.removeProperty("--tsr-status-color-auto");
    const name = c.name !== undefined ? this.text(c.name) : this.seriesName(first);
    const icon = c.icon ? this.text(c.icon) : undefined;
    const firstValues = first?.values.filter((v): v is number => v !== undefined) ?? [];
    const legend = c.show_legend ?? series.length > 1;
    const cardGestures = gestures({ onAction: (kind) => this.act(this.cardActions(), kind), hasDoubleTap: () => TesseraElement.hasDoubleTap(this.cardActions()) });

    return html`${this.renderUserStyles()}
      <ha-card>
        ${c.show_name !== false || c.show_icon !== false
          ? html`<div class="header" role="button" tabindex="0" ${cardGestures}>
              ${c.show_icon === false
                ? nothing
                : icon || !first?.entity
                  ? html`<ha-icon class="icon" .icon=${icon ?? "mdi:chart-line"}></ha-icon>`
                  : html`<ha-state-icon class="icon" .hass=${this.hass} .stateObj=${first.entity}></ha-state-icon>`}
              <span class="name">${c.show_name === false ? "" : name}</span>
              ${first?.entity && this.hass ? html`<span class="meta">${relativeTime(this.hass, first.entity.last_changed)}</span>` : nothing}
            </div>`
          : nothing}
        ${c.show_state !== false || status || c.show_extrema || c.show_average
          ? html`<div class="reading">
              ${c.show_state !== false ? html`<span class="value">${valueText}</span>${unit && !mapLabel ? html`<span class="unit">${unit}</span>` : nothing}` : nothing}
              ${status ? html`<span class="status">${this.text(status.label)}</span>` : nothing}
              ${(c.show_extrema || c.show_average) && firstValues.length
                ? html`<span class="extrema">
                    ${c.show_extrema ? html`<span>${this.t("min")} ${this.format(Math.min(...firstValues))}</span><span>${this.t("max")} ${this.format(Math.max(...firstValues))}</span>` : nothing}
                    ${c.show_average ? html`<span>${this.t("average")} ${this.format(aggregate(firstValues, "avg")!)}</span>` : nothing}
                  </span>`
                : nothing}
            </div>`
          : nothing}
        ${this.renderChart(edges, series)}
        ${legend
          ? html`<div class="legend">
              ${series
                .filter((s) => s.cfg.show_legend !== false)
                .map((s) => {
                  const v = this.current(s.cfg, s.entity);
                  return html`<span style="--c:${s.color}"><i></i>${this.seriesName(s)} <b>${Number.isFinite(v) ? this.format(v, this.unitOf(s)) : "—"}</b></span>`;
                })}
            </div>`
          : nothing}
      </ha-card>`;
  }
}
