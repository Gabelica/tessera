// Tile card features: the segmented selector, a progress bar and the coloured slider inside HA's own tile card.
import { css, html, nothing, unsafeCSS, type PropertyValues } from "lit";
import { property, state } from "lit/decorators.js";
import { fireEvent } from "../shared/actions";
import { TesseraElement } from "../shared/base";
import { computeCssColor, domainOf, isUnavailable } from "../shared/colors";
import { configForm, styleSchema, type ConfigForm, type Schema } from "../shared/editor";
import { numberInfo, snap, stepDecimals, type NumberInfo, type Setpoint } from "../shared/number";
import { computeProgress, type ProgressConfig, type ProgressValue } from "../shared/progress";
import { rangeStyles } from "../shared/range";
import { SEGMENT_PARTS, choiceSource, segmentedEntities, type SegmentedConfig } from "../shared/segmented";
import { partStyles, partVar, type PartDefinition } from "../shared/style";
import type { BaseCardConfig, HomeAssistant } from "../shared/types";
import { segmentedSchema } from "./segmented-card";

/** What HA's tile card passes to a feature: the tile's entity. */
export interface FeatureContext {
  entity_id?: string;
  area_id?: string;
}

const TONE = "var(--tsr-feature-tone, var(--feature-color, var(--state-icon-color, var(--primary-color))))";
const select = (options: [string, string][]) => ({ select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } });
const entityField: Schema = { name: "entity", label: "Entity (empty: the tile's entity)", selector: { entity: {} } };

/**
 * Base of the tile features: the tile's entity (or the feature's own `entity`), HA's feature colour, and the
 * feature height. HA sets `hass`, `context` and `color`.
 */
abstract class TesseraFeature<C extends BaseCardConfig> extends TesseraElement<C> {
  @property({ attribute: false }) context?: FeatureContext;
  @property({ attribute: false }) color?: string;

  /** The entity the feature works on. */
  protected entityId(): string | undefined {
    return this.config?.entity ?? this.context?.entity_id;
  }

  protected override watchedEntities(): string[] {
    const id = this.entityId();
    return id ? [id] : [];
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const own = (this.config as { color?: string } | undefined)?.color;
    if (own) this.style.setProperty("--tsr-feature-tone", computeCssColor(own));
    else this.style.removeProperty("--tsr-feature-tone");
  }
}

/** Whether a tile's entity exists. */
const entityOf = (hass: HomeAssistant, context: FeatureContext) => (context.entity_id ? hass.states[context.entity_id] : undefined);

/* ---------- segmented selector ---------- */

/** Config of `tessera-segmented-feature`: the segmented selector's options. */
export type SegmentedFeatureConfig = BaseCardConfig & SegmentedConfig;

/** Style parts of the segmented feature. */
export const SEGMENTED_FEATURE_PARTS: readonly PartDefinition[] = SEGMENT_PARTS;

/** The segmented selector (labelled choices on a track) as a feature of HA's tile card. */
export class TesseraSegmentedFeature extends TesseraFeature<SegmentedFeatureConfig> {
  static override styles = css`
    :host {
      display: block;
    }
  `;

  /** HA's feature picker offers it for entities with choices (select, climate modes, fan presets, ...). */
  static isSupported(hass: HomeAssistant, context: FeatureContext): boolean {
    const entity = entityOf(hass, context);
    return !!entity && !!choiceSource(entity);
  }

  static getStubConfig(): Partial<SegmentedFeatureConfig> {
    return { type: "custom:tessera-segmented-feature" };
  }

  static getConfigForm(): ConfigForm {
    const [, ...rest] = segmentedSchema();
    return configForm([entityField, ...rest, styleSchema(SEGMENTED_FEATURE_PARTS)]);
  }

  protected override watchedEntities(): string[] {
    const id = this.entityId();
    return [...(id ? [id] : []), ...segmentedEntities(this.config)];
  }

  protected override render() {
    const entity = this.entityId();
    if (!entity && !this.config?.options?.length) return nothing;
    return html`${this.renderUserStyles()}<tessera-segmented .hass=${this.hass} .segment=${{ ...this.config, entity }}></tessera-segmented>`;
  }
}

/* ---------- progress ---------- */

/** Config of `tessera-progress-feature`: the button's `progress:` options, with the entity from the tile. */
export interface ProgressFeatureConfig extends BaseCardConfig, Omit<ProgressConfig, "position" | "style" | "entity"> {
  bar_style?: "bar" | "fill";
}

/** Style parts of the progress feature. */
export const PROGRESS_FEATURE_PARTS: readonly PartDefinition[] = [
  { name: "track", selector: ".track", label: "Track", fallback: { background_color: `color-mix(in srgb, ${TONE} 20%, transparent)`, border_radius: "var(--feature-border-radius, 12px)" } },
  { name: "bar", selector: ".bar", label: "Bar", fallback: { background_color: TONE } },
  { name: "value", selector: ".value", label: "Value", fallback: { color: "var(--primary-text-color)", font_size: "var(--ha-font-size-s, 12px)", font_weight: "var(--ha-font-weight-medium, 500)" } },
];

/** The progress source that fits an entity's domain. */
export function defaultProgressSource(entityId: string | undefined): ProgressConfig["source"] {
  const domain = entityId ? domainOf(entityId) : "";
  if (domain === "light") return "brightness";
  if (domain === "timer") return "timer";
  return "state";
}

/**
 * A progress bar in a tile: brightness, a timer's time left, a numeric state, an attribute or a template as 0 to
 * 100, as a thin bar with the value beside it or as a bar the height of a feature with the value inside.
 */
export class TesseraProgressFeature extends TesseraFeature<ProgressFeatureConfig> {
  private tick?: ReturnType<typeof setInterval>;

  static override styles = [
    css`
      :host {
        display: block;
      }
      .row {
        display: flex;
        align-items: center;
        gap: 10px;
        height: var(--feature-height, 42px);
        box-sizing: border-box;
      }
      .track {
        position: relative;
        flex: 1;
        height: var(--tsr-progress-height, 8px);
        overflow: hidden;
      }
      .bar {
        position: absolute;
        inset: 0 auto 0 0;
        border-radius: inherit;
        transition: width var(--ha-animation-duration-normal, 250ms) ease-out;
      }
      .fill .track {
        height: 100%;
      }
      .fill .value {
        position: absolute;
        inset: 0 12px;
        display: flex;
        align-items: center;
        justify-content: flex-end;
      }
      @media (prefers-reduced-motion: reduce) {
        .bar {
          transition: none;
        }
      }
    `,
    partStyles("progress-feature", PROGRESS_FEATURE_PARTS),
  ];

  /** Offered for every entity; the source decides what it shows. */
  static isSupported(hass: HomeAssistant, context: FeatureContext): boolean {
    return !!entityOf(hass, context);
  }

  static getStubConfig(_hass?: HomeAssistant, context?: FeatureContext): Partial<ProgressFeatureConfig> {
    return { type: "custom:tessera-progress-feature", source: defaultProgressSource(context?.entity_id) };
  }

  static getConfigForm(): ConfigForm {
    return configForm([
      {
        name: "source",
        selector: select([["brightness", "Brightness"], ["timer", "Timer"], ["state", "Numeric state"], ["attribute", "Attribute"], ["template", "Template"]]),
      },
      entityField,
      { name: "attribute", selector: { attribute: {} }, context: { filter_entity: "entity" } },
      { name: "template", selector: { template: {} } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "min", selector: { number: { mode: "box" } } },
          { name: "max", selector: { number: { mode: "box" } } },
          { name: "bar_style", selector: select([["bar", "Thin bar"], ["fill", "Feature-high bar"]]) },
          { name: "height", label: "Bar height (thin bar)", selector: { number: { min: 2, max: 30, mode: "box", unit_of_measurement: "px" } } },
          { name: "color", selector: { ui_color: { include_state: true, include_none: true } } },
          { name: "reverse", selector: { boolean: {} } },
          { name: "show_value", selector: { boolean: {} } },
        ],
      },
      styleSchema(PROGRESS_FEATURE_PARTS),
    ]);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.tick);
    this.tick = undefined;
  }

  /** Redraws every second while a timer runs. */
  private syncTick(progress: ProgressValue | undefined): void {
    if (progress?.ticking && !this.tick) this.tick = setInterval(() => this.requestUpdate(), 1000);
    if (!progress?.ticking && this.tick) {
      clearInterval(this.tick);
      this.tick = undefined;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const h = this.config?.height;
    if (h) this.style.setProperty("--tsr-progress-height", `${h}px`);
    else this.style.removeProperty("--tsr-progress-height");
  }

  protected override render() {
    const c = this.config!;
    if (!this.hass) return nothing;
    const id = this.entityId();
    const { style: _parts, bar_style: _bar, ...rest } = c;
    const config: ProgressConfig = { ...rest, source: c.source ?? defaultProgressSource(id), entity: id, style: undefined, position: undefined };
    const progress = computeProgress(this.hass, config, id, (t) => this.text(t));
    this.syncTick(progress);
    const percent = progress?.percent ?? 0;
    const value = c.show_value && progress ? html`<span class="value">${progress.text}</span>` : nothing;
    return html`${this.renderUserStyles()}
      <div class="row ${c.bar_style === "fill" ? "fill" : ""}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(percent)}>
        <div class="track">
          <div class="bar" style="width:${percent}%"></div>
          ${c.bar_style === "fill" ? value : nothing}
        </div>
        ${c.bar_style === "fill" ? nothing : value}
      </div>`;
  }
}

/* ---------- slider ---------- */

/** Config of `tessera-slider-feature`. */
export interface SliderFeatureConfig extends BaseCardConfig {
  setpoint?: Setpoint;
  min?: number;
  max?: number;
  step?: number;
  slider_style?: "thin" | "thick";
  step_buttons?: boolean;
  show_value?: boolean;
  live_update?: boolean;
  color?: string;
}

const FILL = unsafeCSS(partVar("slider-feature", "fill", "background_color", TONE));
const TRACK = unsafeCSS(partVar("slider-feature", "track", "background_color", `color-mix(in srgb, ${TONE} 20%, transparent)`));
const THUMB = unsafeCSS(partVar("slider-feature", "thumb", "background_color", "#fff"));

/** Style parts of the slider feature. */
export const SLIDER_FEATURE_PARTS: readonly PartDefinition[] = [
  { name: "track", selector: ".slider", label: "Track", fallback: { background_color: `color-mix(in srgb, ${TONE} 20%, transparent)` } },
  { name: "fill", selector: ".slider", label: "Fill", fallback: { background_color: TONE } },
  { name: "thumb", selector: ".slider", label: "Thumb", fallback: { background_color: "#fff" } },
  { name: "value", selector: ".value", label: "Value", fallback: { color: "var(--primary-text-color)", font_size: "var(--ha-font-size-m, 14px)", font_weight: "var(--ha-font-weight-bold, 700)" } },
  {
    name: "step_button",
    selector: ".step",
    label: "− and + buttons",
    fallback: { background_color: "var(--ha-color-fill-neutral-quiet-resting, var(--secondary-background-color))", color: "var(--primary-text-color)", border_radius: "var(--feature-border-radius, 12px)", icon_size: "20px" },
  },
];

/**
 * The number list's coloured slider in a tile, for any entity with a number: input_number and number,
 * light brightness, cover position, media volume, fan speed, climate setpoints. A thick bar like HA's own
 * features or the thin Dom track, with optional − and + buttons and the value.
 */
export class TesseraSliderFeature extends TesseraFeature<SliderFeatureConfig> {
  @state() private pending?: number;
  private dragging = false;
  private sentAt = 0;
  private stepTimer?: ReturnType<typeof setTimeout>;
  private clearTimer?: ReturnType<typeof setTimeout>;

  static override styles = [
    css`
      :host {
        display: block;
        --control-slider-thickness: var(--feature-height, 42px);
        --control-slider-border-radius: var(--feature-border-radius, 12px);
      }
      .row {
        display: flex;
        align-items: center;
        gap: var(--feature-button-spacing, 8px);
        min-height: var(--feature-height, 42px);
      }
      .step {
        flex: none;
        display: grid;
        place-items: center;
        width: var(--feature-height, 42px);
        height: var(--feature-height, 42px);
        border: none;
        cursor: pointer;
        font: inherit;
        -webkit-tap-highlight-color: transparent;
      }
      .value {
        flex: none;
        min-width: 3.5em;
        text-align: right;
      }
    `,
    rangeStyles(FILL, TRACK, THUMB),
    partStyles(
      "slider-feature",
      SLIDER_FEATURE_PARTS.filter((p) => p.name === "value" || p.name === "step_button"),
    ),
  ];

  /** Offered for entities with a number the slider can set. */
  static isSupported(hass: HomeAssistant, context: FeatureContext): boolean {
    const entity = entityOf(hass, context);
    return !!entity && !!numberInfo(entity);
  }

  static getStubConfig(): Partial<SliderFeatureConfig> {
    return { type: "custom:tessera-slider-feature", slider_style: "thick" };
  }

  static getConfigForm(): ConfigForm {
    return configForm([
      entityField,
      {
        type: "grid",
        name: "",
        schema: [
          { name: "slider_style", selector: select([["thick", "Thick bar"], ["thin", "Thin track"]]) },
          { name: "setpoint", label: "Climate setpoint", selector: select([["temperature", "Target"], ["target_temp_low", "Low"], ["target_temp_high", "High"]]) },
          { name: "min", selector: { number: { mode: "box" } } },
          { name: "max", selector: { number: { mode: "box" } } },
          { name: "step", selector: { number: { mode: "box", step: "any" } } },
          { name: "color", selector: { ui_color: { include_state: true, include_none: true } } },
          { name: "step_buttons", label: "− and + buttons", selector: { boolean: {} } },
          { name: "show_value", selector: { boolean: {} } },
          { name: "live_update", label: "Send while dragging", selector: { boolean: {} } },
        ],
      },
      styleSchema(SLIDER_FEATURE_PARTS),
    ]);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.stepTimer);
    clearTimeout(this.clearTimer);
  }

  /** The entity's number with the feature's own range and step applied. */
  private info(): NumberInfo | undefined {
    const entity = this.hass?.states[this.entityId() ?? ""];
    if (!entity) return undefined;
    const unit = this.hass?.config?.unit_system?.temperature ?? "°C";
    const info = numberInfo(entity, this.config?.setpoint, unit);
    if (!info) return undefined;
    const c = this.config!;
    return { ...info, min: c.min ?? info.min, max: c.max ?? info.max, step: c.step ?? info.step };
  }

  /** Sends a value and keeps showing it until HA confirms it, at most 4 s. */
  private send(value: number): void {
    const info = this.info();
    if (!info || !this.hass) return;
    const call = info.call(value);
    this.sentAt = Date.now();
    void this.hass.callService(call.domain, call.service, call.data);
    clearTimeout(this.clearTimer);
    this.clearTimer = setTimeout(() => {
      if (!this.dragging) this.pending = undefined;
    }, 4000);
  }

  /** Slider input: shows the value, and with `live_update` sends it at most every 200 ms. */
  private onInput(e: Event): void {
    this.dragging = true;
    this.pending = Number((e.target as HTMLInputElement).value);
    if (this.config!.live_update && Date.now() - this.sentAt >= 200) this.send(this.pending);
  }

  /** Slider release: sends the final value. */
  private onChange(e: Event): void {
    this.dragging = false;
    this.pending = Number((e.target as HTMLInputElement).value);
    if (this.config!.haptics !== false) fireEvent(window, "haptic", "light");
    this.send(this.pending);
  }

  /** One − or + tap: moves a step and sends after 700 ms without another tap. */
  private stepBy(direction: 1 | -1): void {
    const info = this.info();
    if (!info) return;
    const value = snap((this.pending ?? info.value) + direction * info.step, info.min, info.max, info.step);
    this.pending = value;
    if (this.config!.haptics !== false) fireEvent(window, "haptic", "light");
    clearTimeout(this.stepTimer);
    this.stepTimer = setTimeout(() => this.send(value), 700);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // HA confirmed the value: stop showing the pending one.
    if (changed.has("hass") && this.pending !== undefined && !this.dragging) {
      const info = this.info();
      if (info && Math.abs(info.value - this.pending) < info.step / 2) this.pending = undefined;
    }
  }

  /** A value with as many decimals as the step needs, and the unit. */
  private format(value: number, info: NumberInfo): string {
    const lang = this.hass?.locale?.language ?? this.hass?.language;
    const digits = stepDecimals(info.step);
    const text = new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
    return info.unit ? `${text} ${info.unit}` : text;
  }

  protected override render() {
    const c = this.config!;
    const entity = this.hass?.states[this.entityId() ?? ""];
    const info = this.info();
    if (!entity || !info) return nothing;
    const unavailable = isUnavailable(entity);
    const value = this.pending ?? info.value;
    const percent = info.max === info.min ? 0 : ((value - info.min) / (info.max - info.min)) * 100;
    const step = (direction: 1 | -1) =>
      html`<button class="step" ?disabled=${unavailable} aria-label=${direction > 0 ? "+" : "−"} @click=${() => this.stepBy(direction)}>
        <ha-icon icon=${direction > 0 ? "mdi:plus" : "mdi:minus"}></ha-icon>
      </button>`;
    return html`${this.renderUserStyles()}
      <div class="row">
        ${c.step_buttons ? step(-1) : nothing}
        <input
          class="slider ${c.slider_style === "thin" ? "" : "thick"}"
          type="range"
          style="--p:${Math.min(100, Math.max(0, percent))}%"
          min=${info.min}
          max=${info.max}
          step=${info.step}
          .value=${String(value)}
          ?disabled=${unavailable}
          aria-label=${entity.attributes.friendly_name ?? entity.entity_id}
          @input=${this.onInput}
          @change=${this.onChange}
        />
        ${c.step_buttons ? step(1) : nothing}
        ${c.show_value ? html`<output class="value">${unavailable ? "—" : this.format(value, info)}</output>` : nothing}
      </div>`;
  }
}
