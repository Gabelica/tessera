// The alert bar card `tessera-alert-bar-card`: coloured banners that show while their conditions hold.
import { css, html, nothing, unsafeCSS, type PropertyValues } from "lit";
import { state } from "lit/decorators.js";
import { TesseraElement } from "../shared/base";
import { fireEvent, type ActionSet } from "../shared/actions";
import { checkConditions, conditionEntities } from "../shared/conditions";
import { computeCssColor } from "../shared/colors";
import { actionFields, configForm, styleSchema, stringsSchema, type ConfigForm, type Schema } from "../shared/editor";
import { gestures } from "../shared/gestures";
import { partStyles, partVar, type PartDefinition } from "../shared/style";
import type { ActionConfig, BaseCardConfig, Condition } from "../shared/types";

/** One alert in the bar. */
export interface AlertConfig {
  conditions?: Condition[];
  entity?: string;
  icon?: string;
  text?: string;
  severity?: "info" | "warning" | "error" | "success";
  color?: string;
  action_label?: string;
  dismissible?: boolean;
  tap_action?: ActionConfig;
  hold_action?: ActionConfig;
  double_tap_action?: ActionConfig;
}

/** Config of `tessera-alert-bar-card`. */
export interface AlertBarCardConfig extends BaseCardConfig {
  alerts?: AlertConfig[];
  layout?: "stack" | "carousel";
  sticky?: boolean;
  max_visible?: number;
  /** Seconds each alert shows in the carousel. */
  interval?: number;
}

const SEVERITY_COLOR: Record<string, string> = {
  info: "var(--info-color)",
  warning: "var(--warning-color)",
  error: "var(--error-color)",
  success: "var(--success-color)",
};

const SEVERITY_ICON: Record<string, string> = {
  info: "mdi:information-outline",
  warning: "mdi:alert-outline",
  error: "mdi:alert-circle-outline",
  success: "mdi:check-circle-outline",
};

/**
 * The opposite of the text colour on fills (`text-primary-color`): the gradient darkens under white text and
 * lightens under dark text (Tessera's dark mode), so the text keeps its contrast across the banner.
 */
const AWAY_FROM_TEXT = "rgb(from var(--text-primary-color, #fff) calc(255 - r) calc(255 - g) calc(255 - b))";

/** Style parts of the alert bar. The alert's background falls back to a gradient of its severity colour. */
export const ALERT_BAR_PARTS: readonly PartDefinition[] = [
  {
    name: "alert",
    selector: ".alert",
    label: "Alert",
    fallback: {
      background_color: `linear-gradient(90deg, var(--tsr-tone), color-mix(in srgb, var(--tsr-tone) 72%, ${AWAY_FROM_TEXT}))`,
      border_radius: "var(--ha-card-border-radius, 16px)",
      box_shadow: "none",
      color: "var(--text-primary-color, #fff)",
    },
  },
  { name: "icon", selector: ".alert > ha-icon", label: "Icon", fallback: { color: "inherit", icon_size: "22px" } },
  { name: "text", selector: ".text", label: "Text", fallback: { font_size: "var(--ha-font-size-m, 14px)", font_weight: "var(--ha-font-weight-bold, 700)" } },
  {
    name: "action",
    selector: ".action",
    label: "Action label",
    fallback: { background_color: "color-mix(in srgb, var(--text-primary-color, #fff) 20%, transparent)", color: "inherit", border_radius: "999px", font_size: "13px" },
  },
];

const STRINGS = { dismiss: "Dismiss" };

const ALERT = (prop: "background_color" | "border_radius" | "box_shadow" | "color") =>
  partVar("alert-bar-card", "alert", prop, ALERT_BAR_PARTS[0].fallback[prop]!);

/** The alert's colour: its own `color`, else its severity's HA colour. */
export function alertColor(alert: AlertConfig): string {
  return alert.color ? computeCssColor(alert.color) : SEVERITY_COLOR[alert.severity ?? "info"];
}

/**
 * A bar of banners, like the Dom dashboard's glucose and calendar banners. Each alert shows while its HA
 * conditions hold, with an icon, a text (templates allowed), an optional action label and its own actions; a
 * dismissible one comes back when its conditions stop holding and hold again. With no alert showing the card
 * takes no space.
 */
export class TesseraAlertBarCard extends TesseraElement<AlertBarCardConfig> {
  protected static override readonly defaultStrings = STRINGS;

  /** HA keeps a hidden card connected only when it asks to; the bar must keep watching its conditions. */
  connectedWhileHidden = true;

  @state() private dismissed = new Set<number>();
  @state() private index = 0;
  private timer?: ReturnType<typeof setInterval>;

  static override styles = [
    css`
      :host {
        display: block;
      }
      :host([hidden]) {
        display: none;
      }
      .bar {
        display: grid;
        gap: 8px;
      }
      :host([sticky]) .bar {
        position: fixed;
        z-index: 5;
        top: calc(var(--header-height, 56px) + env(safe-area-inset-top, 0px) + 8px);
        left: 50%;
        transform: translateX(-50%);
        width: min(calc(100vw - 16px), 640px);
      }
      .alert {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        box-sizing: border-box;
        min-height: 44px;
        padding: 6px 10px 6px 14px;
        border: none;
        text-align: left;
        cursor: pointer;
        font: inherit;
        -webkit-tap-highlight-color: transparent;
        background: ${unsafeCSS(ALERT("background_color"))};
        border-radius: ${unsafeCSS(ALERT("border_radius"))};
        box-shadow: ${unsafeCSS(ALERT("box_shadow"))};
        color: ${unsafeCSS(ALERT("color"))};
      }
      .alert:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }
      .alert > ha-icon {
        flex: none;
      }
      .text {
        flex: 1;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .action {
        flex: none;
        padding: 4px 12px;
        font-weight: var(--ha-font-weight-bold, 700);
      }
      .dismiss {
        flex: none;
        display: grid;
        place-items: center;
        width: 32px;
        height: 32px;
        border: none;
        border-radius: 50%;
        background: none;
        color: inherit;
        cursor: pointer;
        --mdc-icon-size: 20px;
      }
      .dots {
        display: flex;
        justify-content: center;
        gap: 6px;
      }
      .dots button {
        width: 6px;
        height: 6px;
        padding: 0;
        border: none;
        border-radius: 50%;
        background: var(--divider-color);
        cursor: pointer;
      }
      .dots button.on {
        background: var(--primary-color);
      }
      @media (prefers-reduced-motion: no-preference) {
        .alert {
          animation: in var(--ha-animation-duration-normal, 250ms) ease-out;
        }
      }
      @keyframes in {
        from {
          opacity: 0;
          transform: translateY(-6px);
        }
      }
    `,
    partStyles("alert-bar-card", ALERT_BAR_PARTS.slice(1)),
  ];

  static getConfigForm(): ConfigForm {
    const select = (options: [string, string][]) => ({ select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } });
    const actions: Record<string, { label?: string; selector: Schema }> = {};
    for (const a of actionFields()) actions[String(a.name)] = { label: a.label as string | undefined, selector: a.selector as Schema };
    return configForm([
      {
        name: "alerts",
        selector: {
          object: {
            multiple: true,
            reorder: true,
            label_field: "text",
            description_field: "severity",
            fields: {
              conditions: { label: "Show while", selector: { condition: {} } },
              text: { label: "Text (templates allowed)", required: true, selector: { template: {} } },
              icon: { label: "Icon", selector: { icon: {} } },
              entity: { label: "Entity (for more-info and toggle actions)", selector: { entity: {} } },
              severity: { label: "Severity", selector: select([["info", "Info"], ["warning", "Warning"], ["error", "Error"], ["success", "Success"]]) },
              color: { label: "Colour (instead of the severity's)", selector: { ui_color: {} } },
              action_label: { label: "Action label (e.g. Open)", selector: { text: {} } },
              dismissible: { label: "Can be dismissed", selector: { boolean: {} } },
              ...actions,
            },
          },
        },
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "layout", selector: select([["stack", "All alerts, stacked"], ["carousel", "One at a time"]]) },
          { name: "max_visible", label: "At most (stacked)", selector: { number: { min: 1, max: 10, mode: "box" } } },
          { name: "interval", label: "Seconds per alert (one at a time)", selector: { number: { min: 2, max: 60, mode: "box" } } },
          { name: "sticky", label: "Stay at the top while scrolling", selector: { boolean: {} } },
        ],
      },
      styleSchema(ALERT_BAR_PARTS),
      stringsSchema(STRINGS),
    ]);
  }

  static getStubConfig(): Partial<AlertBarCardConfig> {
    return { alerts: [{ text: "Something needs your attention", severity: "warning", action_label: "Open" }] };
  }

  protected override watchedEntities(): string[] {
    return (this.config?.alerts ?? []).flatMap((a) => [...conditionEntities(a.conditions), ...(a.entity ? [a.entity] : [])]);
  }

  getCardSize(): number {
    return this.visible().length;
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 4 };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.timer = setInterval(() => this.rotate(), (this.config?.interval ?? 6) * 1000);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.timer);
  }

  /** Moves the carousel to the next alert. */
  private rotate(): void {
    if (this.config?.layout !== "carousel") return;
    const n = this.visible().length;
    if (n > 1) this.index = (this.index + 1) % n;
  }

  /** Indexes of the alerts whose conditions hold and that were not dismissed. */
  private visible(): number[] {
    if (!this.hass || !this.config) return [];
    return (this.config.alerts ?? []).flatMap((a, i) => (checkConditions(this.hass!, a.conditions) && !this.dismissed.has(i) ? [i] : []));
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // A dismissal lasts until the alert's conditions stop holding.
    if (this.hass && this.dismissed.size) {
      const alerts = this.config?.alerts ?? [];
      const keep = [...this.dismissed].filter((i) => alerts[i] && checkConditions(this.hass!, alerts[i].conditions));
      if (keep.length !== this.dismissed.size) this.dismissed = new Set(keep);
    }
    if (changed.has("config") && this.isConnected) {
      clearInterval(this.timer);
      this.timer = setInterval(() => this.rotate(), (this.config?.interval ?? 6) * 1000);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const hidden = this.visible().length === 0;
    if (this.hidden !== hidden) {
      this.hidden = hidden;
      fireEvent(this, "card-visibility-changed", { value: !hidden });
    }
    this.toggleAttribute("sticky", !!this.config?.sticky);
  }

  /** Hides an alert until its conditions go false and true again. */
  private dismiss(ev: Event, i: number): void {
    ev.stopPropagation();
    this.dismissed = new Set([...this.dismissed, i]);
  }

  /** The actions of one alert. */
  private alertActions(a: AlertConfig): ActionSet {
    return { entity: a.entity, tap_action: a.tap_action, hold_action: a.hold_action, double_tap_action: a.double_tap_action };
  }

  /** One banner. */
  private renderAlert(i: number) {
    const a = this.config!.alerts![i];
    const set = this.alertActions(a);
    const icon = a.icon ?? SEVERITY_ICON[a.severity ?? "info"];
    const text = this.text(a.text);
    return html`<div
      class="alert"
      role="button"
      tabindex="0"
      style="--tsr-tone:${alertColor(a)}"
      aria-label=${text}
      ${gestures({ onAction: (kind) => this.act(set, kind), hasDoubleTap: () => TesseraElement.hasDoubleTap(set) })}
    >
      ${icon ? html`<ha-icon icon=${icon}></ha-icon>` : nothing}
      <span class="text">${text}</span>
      ${a.action_label ? html`<span class="action">${this.text(a.action_label)}</span>` : nothing}
      ${a.dismissible
        ? html`<button
            class="dismiss"
            aria-label=${this.t("dismiss")}
            @click=${(ev: Event) => this.dismiss(ev, i)}
            @pointerdown=${(ev: Event) => ev.stopPropagation()}
          >
            <ha-icon icon="mdi:close"></ha-icon>
          </button>`
        : nothing}
    </div>`;
  }

  protected override render() {
    const c = this.config!;
    const shown = this.visible();
    if (!shown.length) return html`${this.renderUserStyles()}`;
    if (c.layout === "carousel") {
      const at = this.index % shown.length;
      return html`${this.renderUserStyles()}
        <div class="bar" role="region" aria-live="polite">
          ${this.renderAlert(shown[at])}
          ${shown.length > 1
            ? html`<div class="dots">
                ${shown.map((_, n) => html`<button class=${n === at ? "on" : ""} aria-label=${String(n + 1)} @click=${() => (this.index = n)}></button>`)}
              </div>`
            : nothing}
        </div>`;
    }
    const limited = c.max_visible ? shown.slice(0, c.max_visible) : shown;
    return html`${this.renderUserStyles()}
      <div class="bar" role="region" aria-live="polite">${limited.map((i) => this.renderAlert(i))}</div>`;
  }
}
