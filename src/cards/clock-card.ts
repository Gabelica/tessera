// The clock card `tessera-clock-card`: digital time with a seconds ring, the date and the weekday.
import { css, html, nothing, unsafeCSS, type PropertyValues } from "lit";
import { state } from "lit/decorators.js";
import { TesseraElement } from "../shared/base";
import { actionsSchema, configForm, styleSchema, type ConfigForm } from "../shared/editor";
import { gestures } from "../shared/gestures";
import { partStyles, partVar, type PartDefinition } from "../shared/style";
import type { BaseCardConfig, PartStyle } from "../shared/types";

/** Config of `tessera-clock-card`. The first group of options are those of the old `clock-card`. */
export interface ClockCardConfig extends BaseCardConfig {
  show_date?: boolean;
  date_format?: "locale" | "dd_mm" | "mm_dd";
  time_format?: "24" | "12" | "auto";
  size?: number;
  show_background?: boolean;
  background_color?: string;
  number_color?: string;
  background_shape?: "square" | "circle";
  show_ring?: boolean;
  show_day?: boolean;
  day_format?: "long" | "short";
  day_position?: "above" | "below" | "inline";
}

const RING_R = 140;
const RING_C = 2 * Math.PI * RING_R;
const RING = partVar("clock-card", "ring", "color", "var(--primary-color)");
const TRACK = partVar("clock-card", "ring_track", "color", "var(--divider-color)");

/** Style parts of the clock card. */
export const CLOCK_PARTS: readonly PartDefinition[] = [
  {
    name: "card",
    selector: "ha-card",
    label: "Card",
    fallback: { background_color: "transparent", blur: "none", border_width: "0px", border_color: "transparent", box_shadow: "none", border_radius: "0px" },
  },
  { name: "ring", selector: ".ring", label: "Seconds ring", fallback: { color: "var(--primary-color)" } },
  { name: "ring_track", selector: ".track", label: "Ring track", fallback: { color: "var(--divider-color)" } },
  { name: "time", selector: ".time", label: "Time", fallback: { color: "var(--primary-text-color)", font_weight: "var(--ha-font-weight-bold, 700)" } },
  { name: "date", selector: ".date", label: "Date", fallback: { color: "var(--primary-text-color)" } },
  { name: "day", selector: ".day", label: "Weekday", fallback: { color: "var(--secondary-text-color)" } },
];

/** The parts drawn with plain rules; the ring colours go into the SVG strokes. */
const RULE_PARTS = CLOCK_PARTS.filter((p) => p.name !== "ring" && p.name !== "ring_track");

/** The time as hours and minutes, with AM/PM for the 12-hour clock. */
export function formatClock(now: Date, twelve: boolean): { time: string; meridiem?: string } {
  const h = now.getHours();
  const hours = twelve ? ((h + 11) % 12) + 1 : h;
  return { time: `${String(hours).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`, meridiem: twelve ? (h >= 12 ? "PM" : "AM") : undefined };
}

/** The date: two-digit day and month in the user's language (`locale`), or fixed `dd_mm` / `mm_dd`. */
export function formatClockDate(now: Date, format: ClockCardConfig["date_format"], language?: string): string {
  const opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit" };
  if (format === "dd_mm") return new Intl.DateTimeFormat("en-GB", opts).format(now);
  if (format === "mm_dd") return new Intl.DateTimeFormat("en-US", opts).format(now);
  return new Intl.DateTimeFormat(language, opts).format(now);
}

/**
 * A digital clock: hours and minutes with a ring that fills over each minute, the date, and the weekday above,
 * below or in front of the date. Text scales with the card. Takes the old `clock-card` options unchanged.
 */
export class TesseraClockCard extends TesseraElement<ClockCardConfig> {
  @state() private now = new Date();
  private timer?: ReturnType<typeof setTimeout>;

  static override styles = [
    css`
      :host {
        display: flex;
        justify-content: center;
        height: 100%;
      }
      ha-card {
        position: relative;
        width: var(--tsr-clock-size, 300px);
        max-width: 100%;
        aspect-ratio: 1 / 1;
        overflow: hidden;
        container-type: inline-size;
        display: grid;
        place-items: center;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      :host([shape="circle"]) ha-card {
        border-radius: 50%;
      }
      ha-card:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        transform: rotate(-90deg);
      }
      circle {
        fill: none;
        stroke-width: 4%;
        stroke-linecap: round;
      }
      .track {
        stroke: ${unsafeCSS(TRACK)};
        opacity: 0.2;
      }
      .ring {
        stroke: ${unsafeCSS(RING)};
        stroke-dasharray: ${RING_C};
        transition: stroke-dashoffset 1s linear;
      }
      .ring.reset {
        transition: none;
      }
      .face {
        position: relative;
        z-index: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2cqw;
        line-height: 1;
        white-space: nowrap;
      }
      .time {
        font-size: 25cqw;
        font-variant-numeric: tabular-nums;
      }
      .time.twelve {
        font-size: 24cqw;
      }
      .meridiem {
        font-size: 0.38em;
        vertical-align: super;
        margin-left: 0.18em;
        letter-spacing: 0.03em;
        opacity: 0.9;
      }
      .date,
      .day {
        font-size: 7cqw;
      }
      @media (prefers-reduced-motion: reduce) {
        .ring {
          transition: none;
        }
      }
    `,
    partStyles("clock-card", RULE_PARTS),
  ];

  static getConfigForm(): ConfigForm {
    const select = (options: [string, string][]) => ({ select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } });
    return configForm([
      {
        type: "grid",
        name: "",
        schema: [
          { name: "time_format", selector: select([["auto", "From the user profile"], ["24", "24 hours"], ["12", "12 hours"]]) },
          { name: "size", selector: { number: { min: 80, max: 1000, mode: "box", unit_of_measurement: "px" } } },
          { name: "show_ring", label: "Seconds ring", selector: { boolean: {} }, default: true },
          { name: "show_date", selector: { boolean: {} }, default: true },
          { name: "date_format", selector: select([["locale", "From the language"], ["dd_mm", "DD/MM"], ["mm_dd", "MM/DD"]]) },
          { name: "show_day", label: "Show weekday", selector: { boolean: {} } },
          { name: "day_format", selector: select([["long", "Long (Monday)"], ["short", "Short (Mon)"]]) },
          { name: "day_position", selector: select([["above", "Above the time"], ["below", "Below the time"], ["inline", "Before the date"]]) },
        ],
      },
      {
        type: "expandable",
        name: "",
        flatten: true,
        title: "Background",
        icon: "mdi:circle-opacity",
        schema: [
          {
            type: "grid",
            name: "",
            schema: [
              { name: "show_background", selector: { boolean: {} } },
              { name: "background_shape", selector: select([["square", "Square"], ["circle", "Circle"]]) },
              { name: "background_color", selector: { ui_color: {} } },
              { name: "number_color", label: "Text colour", selector: { ui_color: {} } },
            ],
          },
        ],
      },
      actionsSchema({ icon: false }),
      styleSchema(CLOCK_PARTS),
    ]);
  }

  static getStubConfig(): Partial<ClockCardConfig> {
    return { show_date: true, show_day: true };
  }

  protected override normalizeConfig(config: ClockCardConfig): ClockCardConfig {
    // The old clock-card's colour options become part styles; a `style:` entry the user wrote wins.
    const style: Record<string, PartStyle> = { ...(config.style ?? {}) };
    const merge = (part: string, values: PartStyle) => (style[part] = { ...values, ...style[part] });
    if (config.number_color) {
      merge("time", { color: config.number_color });
      merge("date", { color: config.number_color });
    }
    if (config.show_background && config.background_color) merge("card", { background_color: config.background_color });
    if (Object.keys(style).length) config.style = style;
    return config;
  }

  protected override watchedEntities(): string[] {
    return [];
  }

  getCardSize(): number {
    return Math.max(2, Math.round((this.config?.size ?? 300) / 56));
  }

  getGridOptions() {
    return { columns: 6, rows: "auto", min_columns: 3 };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.schedule();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Ticks on every whole second. */
  private schedule(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.now = new Date();
      this.schedule();
    }, 1000 - (Date.now() % 1000) + 5);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const c = this.config!;
    if (c.size) this.style.setProperty("--tsr-clock-size", `${c.size}px`);
    else this.style.removeProperty("--tsr-clock-size");
    if (c.background_shape === "circle") this.setAttribute("shape", "circle");
    else this.removeAttribute("shape");
  }

  /** Whether to use the 12-hour clock: the card's setting, else the user's HA profile, else the language. */
  private twelveHour(): boolean {
    const f = this.config?.time_format;
    if (f === "12") return true;
    if (f === "24") return false;
    const profile = this.hass?.locale?.time_format;
    if (profile === "12") return true;
    if (profile === "24") return false;
    const lang = this.hass?.locale?.language ?? this.hass?.language;
    return new Intl.DateTimeFormat(lang, { hour: "numeric" }).resolvedOptions().hour12 === true;
  }

  protected override render() {
    const c = this.config!;
    const now = this.now;
    const lang = this.hass?.locale?.language ?? this.hass?.language;
    const twelve = this.twelveHour();
    const { time, meridiem } = formatClock(now, twelve);
    const date = c.show_date !== false ? formatClockDate(now, c.date_format, lang) : "";
    const day = c.show_day ? new Intl.DateTimeFormat(lang, { weekday: c.day_format === "short" ? "short" : "long" }).format(now) : "";
    const position = c.day_position ?? "above";
    const seconds = now.getSeconds();
    const offset = RING_C - (seconds / 60) * RING_C;
    const dateText = day && position === "inline" ? [day, date].filter(Boolean).join(", ") : date;
    const label = [day, time + (meridiem ? ` ${meridiem}` : ""), date].filter(Boolean).join(", ");

    return html`${this.renderUserStyles()}
      <ha-card
        role="timer"
        tabindex="0"
        aria-label=${label}
        ${gestures({ onAction: (kind) => this.act(this.cardActions(), kind), hasDoubleTap: () => TesseraElement.hasDoubleTap(this.cardActions()) })}
      >
        ${c.show_ring !== false
          ? html`<svg viewBox="0 0 300 300" aria-hidden="true">
              <circle class="track" cx="150" cy="150" r=${RING_R}></circle>
              <circle class="ring ${seconds === 0 ? "reset" : ""}" cx="150" cy="150" r=${RING_R} style="stroke-dashoffset:${offset}"></circle>
            </svg>`
          : nothing}
        <div class="face">
          ${day && position === "above" ? html`<span class="day">${day}</span>` : nothing}
          <span class="time ${twelve ? "twelve" : ""}">${time}${meridiem ? html`<span class="meridiem">${meridiem}</span>` : nothing}</span>
          ${dateText ? html`<span class="date">${dateText}</span>` : nothing}
          ${day && position === "below" ? html`<span class="day">${day}</span>` : nothing}
        </div>
      </ha-card>`;
  }
}
