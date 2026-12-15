// The button card `tessera-button-card`: one entity as a compact, large or icon button, with progress or slider.
import { css, html, nothing, unsafeCSS, type PropertyValues } from "lit";
import { state } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { TesseraElement } from "../shared/base";
import { CHIP_PARTS, chipEntities, chipVisible, type ChipConfig } from "../shared/chip";
import { chipListSchema } from "../shared/chip-editor";
import { computeCssColor, domainOf, isActive, isUnavailable, stateColor } from "../shared/colors";
import { actionsSchema, configForm, contentSchema, stringsSchema, styleSchema, type ConfigForm, type Schema } from "../shared/editor";
import { entityName, formatState, isEntityId, relativeTime, stateContent } from "../shared/entity";
import { gestures } from "../shared/gestures";
import { computeProgress, type ProgressConfig, type ProgressValue } from "../shared/progress";
import { sliderCall, sliderValue, supportsSlider } from "../shared/slider";
import { partStyles, partVar, type PartDefinition } from "../shared/style";
import { isTemplate } from "../shared/templates";
import type { ActionConfig, BaseCardConfig, HassEntity } from "../shared/types";

/** Config of `tessera-button-card`. */
export interface ButtonCardConfig extends BaseCardConfig {
  layout?: "compact" | "large" | "icon";
  subtitle?: string;
  active_style?: "tint" | "fill" | "icon";
  mode?: "button" | "slider";
  slider_live_update?: boolean;
  progress?: ProgressConfig;
  /** Icon layout: a count (entity ID or template) or `state`, drawn as a small badge on the icon. */
  badge?: string;
  sub_buttons?: ChipConfig[];
}

/** Options of the standalone progress-button card, still read so old configs keep working. */
interface LegacyProgressButton {
  timer_entity?: string;
  bar_color?: string;
  bar_height?: number;
  bar_min?: number;
  bar_max?: number;
  reverse?: boolean;
}

const ENTITY_COLOR = "var(--tsr-entity-color)";

/** Style parts of the button card. Chip parts style the sub-buttons. */
export const BUTTON_PARTS: readonly PartDefinition[] = [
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
  {
    name: "card_active",
    selector: "ha-card.active",
    label: "Card when active",
    fallback: {
      background_color: ENTITY_COLOR,
      background_opacity: "var(--tessera-tint-strength, 17%)",
      border_color: `color-mix(in srgb, ${ENTITY_COLOR} 40%, transparent)`,
    },
  },
  {
    name: "icon_background",
    selector: ".icon-wrap",
    label: "Icon circle",
    fallback: { background_color: "var(--ha-color-fill-neutral-normal-resting, var(--secondary-background-color))", border_radius: "50%" },
  },
  { name: "icon", selector: ".icon", label: "Icon", fallback: { color: "var(--secondary-text-color)", icon_size: "20px" } },
  {
    name: "icon_active",
    selector: "ha-card.active .icon-wrap",
    label: "Icon when active",
    fallback: {
      background_color: ENTITY_COLOR,
      color: `color-mix(in srgb, ${ENTITY_COLOR} 22%, black)`,
      box_shadow: "var(--tessera-glow, none)",
    },
  },
  {
    name: "name",
    selector: ".name",
    label: "Name",
    fallback: { color: "var(--primary-text-color)", font_size: "var(--ha-font-size-m, 14px)", font_weight: "var(--ha-font-weight-bold, 700)" },
  },
  { name: "state", selector: ".state", label: "State", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-s, 12.5px)" } },
  { name: "subtitle", selector: ".subtitle", label: "Subtitle", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-s, 12.5px)" } },
  { name: "progress", selector: ".progress-bar", label: "Progress bar", fallback: { background_color: ENTITY_COLOR } },
  { name: "progress_track", selector: ".progress-track", label: "Progress track", fallback: { background_color: "transparent" } },
  { name: "slider_fill", selector: ".slider-fill", label: "Slider fill", fallback: { background_color: ENTITY_COLOR, background_opacity: "30%" } },
  {
    name: "badge",
    selector: ".badge",
    label: "Icon badge",
    fallback: { background_color: "var(--error-color)", color: "var(--text-primary-color, #fff)", font_size: "10px" },
  },
  ...CHIP_PARTS,
];

/** Per-domain default tap action. */
function defaultTap(entity: HassEntity | undefined): ActionConfig {
  if (!entity) return { action: "none" };
  if (isUnavailable(entity)) return { action: "more-info" };
  const domain = domainOf(entity.entity_id);
  if (["light", "switch", "input_boolean", "fan", "cover", "siren", "humidifier"].includes(domain)) return { action: "toggle" };
  if (domain === "script" || domain === "scene") return { action: "perform-action", perform_action: `${domain}.turn_on`, target: { entity_id: entity.entity_id } };
  if (domain === "button" || domain === "input_button") return { action: "perform-action", perform_action: `${domain}.press`, target: { entity_id: entity.entity_id } };
  return { action: "more-info" };
}

/** Keeps a sub-button's own gestures from also reaching the card. */
const stop = (e: Event) => e.stopPropagation();

const STRINGS = { time_left: "{time} left", last_run: "{time}" };

/**
 * One entity as a button: tap to toggle or run, hold for more-info, with an optional progress bar or slider.
 * Layouts: compact (round icon with name and state), large (two text lines), icon (icon only with a badge).
 */
export class TesseraButtonCard extends TesseraElement<ButtonCardConfig> {
  protected static override readonly defaultStrings: Record<string, string> = STRINGS;

  /** The slider value while dragging or waiting for HA to confirm it; undefined otherwise. */
  @state() private pending?: number;
  private pendingTimer?: ReturnType<typeof setTimeout>;
  private tick?: ReturnType<typeof setInterval>;
  private drag?: { pointerId: number; startX: number; startY: number; dragging: boolean; rect: DOMRect };
  private lastSent?: number;

  static override styles = [
    css`
      :host {
        display: block;
        height: 100%;
        --tsr-entity-color: var(--state-icon-color);
      }
      ha-card {
        position: relative;
        height: 100%;
        min-height: 56px;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px;
        overflow: hidden;
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        -webkit-tap-highlight-color: transparent;
        touch-action: manipulation;
        outline: none;
        transition:
          background-color var(--ha-animation-duration-normal, 200ms) ease,
          border-color var(--ha-animation-duration-normal, 200ms) ease;
      }
      ha-card.slider {
        touch-action: pan-y;
      }
      ha-card:focus-visible {
        box-shadow: 0 0 0 2px var(--primary-color);
      }
      ha-card.unavailable {
        opacity: 0.55;
      }
      ha-card.unavailable .icon {
        color: var(--state-unavailable-color);
      }
      .icon-wrap {
        position: relative;
        z-index: 1;
        flex: none;
        width: 32px;
        height: 32px;
        display: grid;
        place-items: center;
        transition:
          background-color var(--ha-animation-duration-normal, 200ms) ease,
          box-shadow var(--ha-animation-duration-normal, 200ms) ease;
      }
      ha-card.active .icon {
        color: inherit;
      }
      .icon-wrap.interactive {
        cursor: pointer;
      }
      .entity-picture {
        width: 100%;
        height: 100%;
        border-radius: 50%;
        object-fit: cover;
      }
      .texts {
        position: relative;
        z-index: 1;
        display: grid;
        line-height: 1.2;
        min-width: 0;
        flex: 1 1 auto;
      }
      .name,
      .state,
      .subtitle {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      ha-card.active .state {
        color: var(--primary-text-color);
      }
      .subs {
        position: relative;
        z-index: 1;
        display: flex;
        gap: 4px;
        flex: none;
      }

      /* large */
      :host([layout="large"]) ha-card {
        min-height: 72px;
        padding: 12px;
        gap: 12px;
      }
      :host([layout="large"]) .icon-wrap {
        width: 44px;
        height: 44px;
        --mdc-icon-size: 24px;
      }
      :host([layout="large"]) .name {
        font-size: var(--ha-font-size-l, 16px);
      }

      /* icon only */
      :host([layout="icon"]) ha-card {
        justify-content: center;
        padding: 6px;
      }
      :host([layout="icon"]) .icon-wrap {
        width: 40px;
        height: 40px;
      }
      .badge {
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
        font-weight: 600;
        line-height: 1;
      }

      /* active looks */
      :host([active-style="fill"]) ha-card.active {
        background: ${unsafeCSS(ENTITY_COLOR)};
        border-color: transparent;
      }
      :host([active-style="fill"]) ha-card.active .name,
      :host([active-style="fill"]) ha-card.active .state,
      :host([active-style="fill"]) ha-card.active .subtitle {
        color: color-mix(in srgb, ${unsafeCSS(ENTITY_COLOR)} 22%, black);
      }
      :host([active-style="fill"]) ha-card.active .icon-wrap {
        background: color-mix(in srgb, white 30%, transparent);
        box-shadow: none;
      }
      :host([active-style="icon"]) ha-card.active {
        background: ${unsafeCSS(partVar("button", "card", "background_color", "var(--ha-color-fill-neutral-quiet-resting, var(--ha-card-background))"))};
        border-color: ${unsafeCSS(partVar("button", "card", "border_color", "var(--ha-card-border-color, var(--divider-color))"))};
      }
      :host([active-style="icon"]) ha-card.active .icon-wrap {
        background: transparent;
        box-shadow: none;
        color: ${unsafeCSS(ENTITY_COLOR)};
      }

      /* progress and slider */
      .progress-track {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: var(--tsr-progress-height, 4px);
        z-index: 0;
        pointer-events: none;
      }
      .progress-track.top {
        top: 0;
        bottom: auto;
      }
      .progress-track.fill {
        top: 0;
        height: auto;
      }
      .progress-bar {
        height: 100%;
        transition: width var(--ha-animation-duration-normal, 200ms) linear;
      }
      .progress-track.fill .progress-bar {
        opacity: 0.3;
      }
      .slider-fill {
        position: absolute;
        inset: 0 auto 0 0;
        z-index: 0;
        pointer-events: none;
        transition: width var(--ha-animation-duration-fast, 150ms) ease;
      }
      ha-card.dragging .slider-fill {
        transition: none;
      }
      @media (prefers-reduced-motion: reduce) {
        ha-card,
        .icon-wrap,
        .progress-bar,
        .slider-fill {
          transition: none;
        }
      }
    `,
    partStyles("button", BUTTON_PARTS.filter((p) => !CHIP_PARTS.includes(p))),
  ];

  static getConfigForm(): ConfigForm {
    const select = (options: [string, string][]) => ({ select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } });
    const progress: Schema = {
      type: "expandable",
      name: "progress",
      title: "Progress",
      icon: "mdi:progress-helper",
      schema: [
        {
          name: "source",
          selector: select([
            ["none", "None"],
            ["brightness", "Brightness"],
            ["timer", "Timer"],
            ["state", "Numeric state"],
            ["attribute", "Attribute"],
            ["template", "Template"],
          ]),
        },
        { name: "entity", selector: { entity: {} } },
        { name: "attribute", selector: { attribute: {} }, context: { filter_entity: "entity" } },
        { name: "template", selector: { template: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "min", selector: { number: { mode: "box" } } },
            { name: "max", selector: { number: { mode: "box" } } },
            { name: "style", selector: select([["bar", "Bar"], ["fill", "Fill the button"]]) },
            { name: "position", selector: select([["bottom", "Bottom"], ["top", "Top"]]) },
            { name: "height", selector: { number: { min: 1, max: 20, mode: "box", unit_of_measurement: "px" } } },
            { name: "color", selector: { ui_color: { include_state: true, include_none: true } } },
            { name: "reverse", selector: { boolean: {} } },
            { name: "show_value", selector: { boolean: {} } },
          ],
        },
      ],
    };
    return configForm([
      ...contentSchema(),
      {
        type: "grid",
        name: "",
        schema: [
          { name: "layout", selector: select([["compact", "Compact"], ["large", "Large"], ["icon", "Icon only"]]) },
          { name: "active_style", selector: select([["tint", "Tint"], ["fill", "Fill"], ["icon", "Icon only"]]) },
          { name: "mode", selector: select([["button", "Button"], ["slider", "Slider"]]) },
          { name: "slider_live_update", selector: { boolean: {} } },
        ],
      },
      { name: "subtitle", selector: { template: {} } },
      { name: "badge", selector: { text: {} } },
      progress,
      chipListSchema("sub_buttons", "Sub-buttons"),
      actionsSchema(),
      styleSchema(BUTTON_PARTS),
      stringsSchema(STRINGS),
    ]);
  }

  static getStubConfig(_hass: unknown, entities: string[] = []): Partial<ButtonCardConfig> {
    const entity = entities.find((e) => e.startsWith("light.")) ?? entities[0];
    return entity ? { entity } : { name: "Button", icon: "mdi:gesture-tap-button" };
  }

  protected override normalizeConfig(config: ButtonCardConfig): ButtonCardConfig {
    const legacy = config as ButtonCardConfig & LegacyProgressButton;
    if (!config.progress && (legacy.timer_entity || legacy.bar_color || legacy.bar_height || legacy.bar_min !== undefined || legacy.bar_max !== undefined)) {
      config.progress = {
        source: legacy.timer_entity ? "timer" : "state",
        entity: legacy.timer_entity,
        color: legacy.bar_color,
        height: legacy.bar_height,
        min: legacy.bar_min,
        max: legacy.bar_max,
        reverse: legacy.reverse,
      };
    }
    if (!config.progress && config.entity?.startsWith("light.") && config.mode !== "slider") config.progress = { source: "brightness" };
    if (!config.progress) config.progress = { source: "none" };
    return config;
  }

  protected override watchedEntities(): string[] {
    const c = this.config!;
    const ids = c.entity ? [c.entity] : [];
    if (c.progress?.entity) ids.push(c.progress.entity);
    if (isEntityId(c.badge)) ids.push(c.badge);
    for (const sub of c.sub_buttons ?? []) ids.push(...chipEntities(sub));
    return ids;
  }

  getCardSize(): number {
    return this.config?.layout === "large" ? 2 : 1;
  }

  getGridOptions() {
    const layout = this.config?.layout ?? "compact";
    if (layout === "icon") return { columns: 3, rows: 1, min_columns: 2 };
    // Large buttons are as tall as their two text lines; a fixed two rows left empty space.
    if (layout === "large") return { columns: 6, rows: "auto", min_columns: 4 };
    return { columns: 6, rows: 1, min_columns: 3 };
  }

  protected override cardActions() {
    const c = this.config!;
    const entity = this.stateObj();
    const unavailable = !!entity && isUnavailable(entity);
    return {
      entity: c.entity,
      tap_action: unavailable ? { action: "more-info" as const } : (c.tap_action ?? defaultTap(entity)),
      hold_action: c.hold_action ?? (c.entity ? { action: "more-info" as const } : undefined),
      double_tap_action: c.double_tap_action,
    };
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.tick);
    this.tick = undefined;
    clearTimeout(this.pendingTimer);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const c = this.config!;
    const entity = this.stateObj();
    let color: string | undefined;
    if (c.color) color = computeCssColor(this.text(c.color));
    else if (entity) color = isActive(entity) || domainOf(entity.entity_id) === "light" ? stateColor(entity) : undefined;
    if (color) this.style.setProperty("--tsr-entity-color", color);
    else this.style.removeProperty("--tsr-entity-color");
    const pc = c.progress?.color;
    if (pc) this.style.setProperty("--tsr-progress-background-color", computeCssColor(pc));
    else this.style.removeProperty("--tsr-progress-background-color");
    if (c.progress?.height) this.style.setProperty("--tsr-progress-height", `${c.progress.height}px`);
    else this.style.removeProperty("--tsr-progress-height");
    this.setAttribute("layout", c.layout ?? "compact");
    this.setAttribute("active-style", c.active_style ?? "tint");

    // A confirmed slider value ends the pending state.
    if (changed.has("hass") && this.pending !== undefined && !this.drag?.dragging && entity && this.lastSent !== undefined) {
      if (Math.abs(sliderValue(entity) - this.lastSent) <= 1) this.pending = undefined;
    }
  }

  /** Starts or stops the one-second redraw that a running timer needs. */
  private syncTick(progress: ProgressValue | undefined): void {
    if (progress?.ticking && !this.tick) this.tick = setInterval(() => this.requestUpdate(), 1000);
    if (!progress?.ticking && this.tick) {
      clearInterval(this.tick);
      this.tick = undefined;
    }
  }

  /** The text of the state line: `state_content` when set, else the domain default. */
  private stateText(entity: HassEntity, progress: ProgressValue | undefined): string {
    const c = this.config!;
    if (!this.hass) return "";
    if (isUnavailable(entity)) return formatState(this.hass, entity);
    if (c.progress?.show_value && progress) {
      return c.progress.source === "timer" ? this.t("time_left", { time: progress.text }) : progress.text;
    }
    if (c.state_content !== undefined) return stateContent(this.hass, entity, c.state_content);
    const domain = domainOf(entity.entity_id);
    const a = entity.attributes;
    if (this.pending !== undefined && supportsSlider(entity)) return `${Math.round(this.pending)} %`;
    switch (domain) {
      case "light":
        return entity.state === "on" && typeof a.brightness === "number" ? `${Math.round(a.brightness / 2.55)} %` : formatState(this.hass, entity);
      case "script":
        return entity.state === "on" ? formatState(this.hass, entity) : a.last_triggered ? this.t("last_run", { time: relativeTime(this.hass, a.last_triggered) }) : "";
      case "scene":
      case "button":
      case "input_button":
        return Number.isNaN(Date.parse(entity.state)) ? "" : this.t("last_run", { time: relativeTime(this.hass, entity.state) });
      case "cover":
        return typeof a.current_position === "number" && entity.state === "open" ? `${a.current_position} %` : formatState(this.hass, entity);
      case "media_player":
        return a.media_title ?? formatState(this.hass, entity);
      case "climate": {
        const unit = a.temperature_unit ?? "°";
        const target = a.temperature ?? (a.target_temp_low !== undefined ? `${a.target_temp_low}–${a.target_temp_high}` : undefined);
        const parts = [entity.state === "off" ? formatState(this.hass, entity) : target !== undefined ? `${target} ${unit}` : "", a.current_temperature !== undefined ? `${a.current_temperature} ${unit}` : ""];
        return parts.filter(Boolean).join(" · ");
      }
      default:
        return formatState(this.hass, entity);
    }
  }

  /** The icon layout's badge text: the state, a count (hidden at 0) or a template result. */
  private badgeText(entity: HassEntity | undefined): string {
    const badge = this.config!.badge;
    if (!badge) return "";
    if (badge === "state") return entity && this.hass ? formatState(this.hass, entity) : "";
    const raw = isTemplate(badge) ? this.text(badge) : isEntityId(badge) ? this.hass?.states[badge]?.state : badge;
    const n = Number(raw);
    if (raw === undefined || raw === "" || n === 0) return "";
    return Number.isFinite(n) && n > 99 ? "99+" : String(raw);
  }

  // Slider dragging. The gesture handler cancels a tap once the pointer moves, so dragging never toggles.

  private readonly onPointerDown = (e: PointerEvent) => {
    if (this.config?.mode !== "slider" || e.button !== 0) return;
    const entity = this.stateObj();
    if (!supportsSlider(entity) || isUnavailable(entity!)) return;
    const card = e.currentTarget as HTMLElement;
    this.drag = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, dragging: false, rect: card.getBoundingClientRect() };
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.dragging) {
      const dx = Math.abs(e.clientX - d.startX);
      const dy = Math.abs(e.clientY - d.startY);
      if (dy > dx && dy > 10) {
        this.drag = undefined; // a vertical scroll, not a slide
        return;
      }
      if (dx < 10) return;
      d.dragging = true;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    const percent = d.rect.width ? ((e.clientX - d.rect.left) / d.rect.width) * 100 : 0;
    this.pending = Math.min(100, Math.max(0, percent));
    if (this.config?.slider_live_update) this.send(this.pending, true);
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointerId) return;
    this.drag = undefined;
    if (d.dragging && this.pending !== undefined) this.send(this.pending, false);
  };

  /** When the last live slider update was sent. */
  private liveAt = 0;

  /** Sends the slider value to HA; while live updating, at most every 200 ms. */
  private send(percent: number, live: boolean): void {
    const entity = this.stateObj();
    if (!entity || !this.hass) return;
    const now = Date.now();
    if (live && now - this.liveAt < 200) return;
    this.liveAt = now;
    const call = sliderCall(entity, percent);
    this.lastSent = Math.round(percent);
    void this.hass.callService(call.domain, call.service, call.data);
    clearTimeout(this.pendingTimer);
    // Show the sent value until HA reports it, or give up after a few seconds.
    this.pendingTimer = setTimeout(() => {
      if (!this.drag?.dragging) this.pending = undefined;
    }, 4000);
  }

  protected override render() {
    const c = this.config!;
    const entity = this.stateObj();
    const layout = c.layout ?? "compact";
    const hass = this.hass;
    const unavailable = !!entity && isUnavailable(entity);
    const active = !!entity && !unavailable && isActive(entity);
    const slider = c.mode === "slider" && supportsSlider(entity) && !unavailable;
    const progress = hass && !slider ? computeProgress(hass, c.progress, c.entity, (t) => this.text(t)) : undefined;
    this.syncTick(progress);

    const name = c.name !== undefined ? this.text(c.name) : entityName(entity);
    const iconText = c.icon ? this.text(c.icon) : undefined;
    const showIcon = c.show_icon !== false;
    const showName = c.show_name !== false && layout !== "icon";
    const showState = c.show_state !== false && layout !== "icon" && !!entity;
    const subtitle = c.subtitle !== undefined ? this.text(c.subtitle) : "";
    const stateText = showState && entity ? this.stateText(entity, progress) : "";
    const picture = c.show_entity_picture ? entity?.attributes.entity_picture : undefined;
    const badge = layout === "icon" ? this.badgeText(entity) : "";
    const subs = layout === "icon" ? [] : (c.sub_buttons ?? []).filter((s) => chipVisible(hass, s));
    const sliderPercent = slider && entity ? (this.pending ?? sliderValue(entity)) : 0;
    const progressPosition = c.progress?.style === "fill" ? "fill" : (c.progress?.position ?? "bottom");
    const ownIcon = this.iconHasOwnActions();
    const label = [name, stateText].filter(Boolean).join(", ");

    return html`${this.renderUserStyles()}
      <ha-card
        class="${active ? "active" : ""} ${unavailable ? "unavailable" : ""} ${slider ? "slider" : ""} ${this.drag?.dragging ? "dragging" : ""}"
        role=${slider ? "slider" : "button"}
        tabindex="0"
        aria-label=${label || nothing}
        aria-pressed=${ifDefined(!slider && entity ? String(active) : undefined)}
        aria-valuenow=${ifDefined(slider ? String(Math.round(sliderPercent)) : undefined)}
        aria-valuemin=${ifDefined(slider ? "0" : undefined)}
        aria-valuemax=${ifDefined(slider ? "100" : undefined)}
        data-state=${ifDefined(entity?.state)}
        @pointerdown=${this.onPointerDown}
        @pointermove=${this.onPointerMove}
        @pointerup=${this.onPointerUp}
        @pointercancel=${this.onPointerUp}
        ${gestures({ onAction: (kind) => this.act(this.cardActions(), kind), hasDoubleTap: () => TesseraElement.hasDoubleTap(this.cardActions()) })}
      >
        ${slider ? html`<div class="slider-fill" style="width:${sliderPercent}%"></div>` : nothing}
        ${progress
          ? html`<div class="progress-track ${progressPosition}"><div class="progress-bar" style="width:${progress.percent}%"></div></div>`
          : nothing}
        ${showIcon
          ? html`<div
              class="icon-wrap ${ownIcon ? "interactive" : ""}"
              ${ownIcon
                ? gestures({
                    onAction: (kind) => this.act(this.iconActions(), kind),
                    hasDoubleTap: () => TesseraElement.hasDoubleTap(this.iconActions()),
                    isolate: true,
                  })
                : nothing}
            >
              ${picture
                ? html`<img class="entity-picture" src=${picture} alt="" />`
                : entity && !iconText
                  ? html`<ha-state-icon class="icon" .hass=${hass} .stateObj=${entity}></ha-state-icon>`
                  : html`<ha-icon class="icon" .icon=${iconText ?? "mdi:gesture-tap-button"}></ha-icon>`}
              ${badge ? html`<span class="badge">${badge}</span>` : nothing}
            </div>`
          : nothing}
        ${showName || stateText || subtitle
          ? html`<div class="texts">
              ${showName && name ? html`<span class="name">${name}</span>` : nothing}
              ${layout === "large" && subtitle ? html`<span class="subtitle">${subtitle}</span>` : nothing}
              ${stateText ? html`<span class="state">${stateText}</span>` : nothing}
            </div>`
          : nothing}
        ${subs.length ? html`<div class="subs" @pointerdown=${stop} @pointerup=${stop} @keydown=${stop}>${subs.map((s) => html`<tessera-chip .hass=${hass} .chip=${s}></tessera-chip>`)}</div>` : nothing}
      </ha-card>`;
  }
}
