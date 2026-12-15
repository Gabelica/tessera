// The heading card `tessera-heading-card`: section header with buttons, or a separator line.
import { css, html, nothing, unsafeCSS } from "lit";
import { TesseraElement } from "../shared/base";
import { CHIP_PARTS, chipEntities, chipVisible, type ChipConfig } from "../shared/chip";
import { chipListSchema } from "../shared/chip-editor";
import { actionsSchema, configForm, styleSchema, type ConfigForm } from "../shared/editor";
import { gestures } from "../shared/gestures";
import { hasAction } from "../shared/actions";
import { computeCssColor } from "../shared/colors";
import { partStyles, partVar, type PartDefinition } from "../shared/style";
import type { BaseCardConfig } from "../shared/types";

/** Where the separator line is drawn, relative to the title. */
export type LinePosition = "none" | "after" | "before" | "both";

/** Config of `tessera-heading-card`. */
export interface HeadingCardConfig extends BaseCardConfig {
  title?: string;
  subtitle?: string;
  meta?: string;
  buttons?: ChipConfig[];
  line?: LinePosition;
  line_color?: string;
  line_thickness?: number;
  line_style?: "solid" | "dashed" | "dotted";
  line_opacity?: number;
  size?: "normal" | "large";
}

/** Style parts of the heading card. Chip parts style the buttons. */
export const HEADING_PARTS: readonly PartDefinition[] = [
  {
    name: "card",
    selector: "ha-card",
    label: "Card",
    fallback: { background_color: "transparent", blur: "none", border_width: "0px", border_color: "transparent", box_shadow: "none", border_radius: "0px" },
  },
  { name: "icon", selector: ".icon", label: "Icon", fallback: { color: "var(--primary-color)", icon_size: "var(--ha-heading-card-icon-size, 22px)" } },
  {
    name: "title",
    selector: ".title",
    label: "Title",
    fallback: {
      color: "var(--ha-heading-card-title-color, var(--primary-text-color))",
      font_size: "var(--ha-heading-card-title-font-size, var(--ha-font-size-l, 16px))",
      font_weight: "var(--ha-heading-card-title-font-weight, var(--ha-font-weight-bold, 600))",
    },
  },
  {
    name: "subtitle",
    selector: ".subtitle",
    label: "Subtitle",
    fallback: {
      color: "var(--ha-heading-card-subtitle-color, var(--secondary-text-color))",
      font_size: "var(--ha-heading-card-subtitle-font-size, var(--ha-font-size-s, 12px))",
      font_weight: "var(--ha-heading-card-subtitle-font-weight, var(--ha-font-weight-normal, 400))",
    },
  },
  { name: "meta", selector: ".meta", label: "Meta text", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-s, 12px)" } },
  ...CHIP_PARTS,
];

const DEFAULT_STRINGS = {};

/** The line colour: `line_color`, then the card's theme variable (part `line`, property `color`), then HA's divider colour. */
const LINE_COLOR = unsafeCSS(partVar("heading-card", "line", "color", "var(--divider-color)"));

/**
 * A section header: icon, title, subtitle and a meta text on the left, chip buttons on the right, and an optional
 * line (a separator) before or after the title. Covers block headers and separator lines alike.
 */
export class TesseraHeadingCard extends TesseraElement<HeadingCardConfig> {
  protected static override readonly defaultStrings: Record<string, string> = DEFAULT_STRINGS;

  static override styles = [
    css`
      ha-card {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 4px 4px;
        height: 100%;
        box-sizing: border-box;
        min-height: var(--ha-badge-size, 36px);
      }
      .lead {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        border-radius: 8px;
        outline: none;
      }
      .lead.interactive {
        cursor: pointer;
      }
      .lead:focus-visible {
        box-shadow: 0 0 0 2px var(--primary-color);
      }
      .texts {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .title,
      .subtitle,
      .meta {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 1.25;
      }
      :host([size="large"]) .title {
        font-size: calc(var(--ha-heading-card-title-font-size, 16px) * 1.35);
      }
      .line {
        flex: 1 1 24px;
        min-width: 24px;
        border-top-width: var(--tsr-line-thickness, 1px);
        border-top-style: var(--tsr-line-style, solid);
        border-top-color: color-mix(
          in srgb,
          ${LINE_COLOR} var(--tsr-line-opacity, 100%),
          transparent
        );
      }
      .spacer {
        flex: 1 1 auto;
      }
      .meta {
        flex: 0 1 auto;
      }
      .buttons {
        display: flex;
        gap: 6px;
        flex: 0 0 auto;
      }
    `,
    partStyles("heading-card", HEADING_PARTS.filter((p) => !CHIP_PARTS.includes(p))),
  ];

  static getConfigForm(): ConfigForm {
    return configForm([
      {
        type: "grid",
        name: "",
        schema: [
          { name: "title", selector: { template: {} } },
          { name: "icon", selector: { icon: {} } },
        ],
      },
      { name: "subtitle", selector: { template: {} } },
      { name: "meta", selector: { template: {} } },
      chipListSchema("buttons", "Buttons"),
      {
        type: "expandable",
        name: "",
        flatten: true,
        title: "Line and size",
        icon: "mdi:minus",
        schema: [
          {
            type: "grid",
            name: "",
            schema: [
              {
                name: "line",
                selector: {
                  select: {
                    mode: "dropdown",
                    options: [
                      { value: "none", label: "None" },
                      { value: "after", label: "After the title" },
                      { value: "before", label: "Before the title" },
                      { value: "both", label: "Both sides" },
                    ],
                  },
                },
              },
              {
                name: "size",
                selector: { select: { mode: "dropdown", options: [{ value: "normal", label: "Normal" }, { value: "large", label: "Large" }] } },
              },
              { name: "line_color", selector: { ui_color: { include_none: true } } },
              {
                name: "line_style",
                selector: {
                  select: { mode: "dropdown", options: [{ value: "solid", label: "Solid" }, { value: "dashed", label: "Dashed" }, { value: "dotted", label: "Dotted" }] },
                },
              },
              { name: "line_thickness", selector: { number: { min: 1, max: 10, step: 1, mode: "box", unit_of_measurement: "px" } } },
              { name: "line_opacity", selector: { number: { min: 0, max: 100, step: 1, mode: "slider", unit_of_measurement: "%" } } },
            ],
          },
        ],
      },
      { name: "entity", selector: { entity: {} } },
      actionsSchema({ icon: false }),
      styleSchema(HEADING_PARTS),
    ]);
  }

  static getStubConfig(): Partial<HeadingCardConfig> {
    return { title: "Living room", icon: "mdi:sofa-outline" };
  }

  protected override normalizeConfig(config: HeadingCardConfig): HeadingCardConfig {
    // Options from the separator this card replaces.
    const legacy = config as HeadingCardConfig & { name?: string };
    if (config.title === undefined && legacy.name !== undefined) config.title = legacy.name;
    return config;
  }

  protected override watchedEntities(): string[] {
    const c = this.config!;
    return [...(c.entity ? [c.entity] : []), ...(c.buttons ?? []).flatMap(chipEntities)];
  }

  getCardSize(): number {
    return 1;
  }

  getGridOptions() {
    return { columns: "full", rows: "auto" };
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    super.updated(changed);
    if (!changed.has("config")) return;
    const c = this.config!;
    const set = (name: string, value: string | undefined) => (value === undefined ? this.style.removeProperty(name) : this.style.setProperty(name, value));
    set("--tsr-line-color", c.line_color ? computeCssColor(c.line_color) : undefined);
    set("--tsr-line-thickness", c.line_thickness !== undefined ? `${c.line_thickness}px` : undefined);
    set("--tsr-line-style", c.line_style);
    set("--tsr-line-opacity", c.line_opacity !== undefined ? `${Math.max(0, Math.min(100, c.line_opacity))}%` : undefined);
    if (c.size === "large") this.setAttribute("size", "large");
    else this.removeAttribute("size");
  }

  protected override render() {
    const c = this.config!;
    const line = c.line ?? "none";
    const title = this.text(c.title);
    const subtitle = this.text(c.subtitle);
    const meta = this.text(c.meta);
    const icon = this.text(c.icon);
    const buttons = (c.buttons ?? []).filter((b) => chipVisible(this.hass, b));
    const actions = this.cardActions();
    const interactive = hasAction(actions.tap_action) || hasAction(actions.hold_action) || hasAction(actions.double_tap_action);
    const lineBefore = line === "before" || line === "both";
    const lineAfter = line === "after" || line === "both";

    return html`${this.renderUserStyles()}
      <ha-card>
        ${lineBefore ? html`<div class="line" part="line"></div>` : nothing}
        <div
          class="lead ${interactive ? "interactive" : ""}"
          role=${interactive ? "button" : "heading"}
          aria-level=${interactive ? nothing : "2"}
          tabindex=${interactive ? "0" : nothing}
          ${gestures({ onAction: (kind) => this.act(this.cardActions(), kind), hasDoubleTap: () => TesseraElement.hasDoubleTap(this.cardActions()) })}
        >
          ${icon ? html`<ha-icon class="icon" .icon=${icon}></ha-icon>` : nothing}
          <div class="texts">
            ${title ? html`<span class="title">${title}</span>` : nothing}
            ${subtitle ? html`<span class="subtitle">${subtitle}</span>` : nothing}
          </div>
        </div>
        ${lineAfter ? html`<div class="line" part="line"></div>` : html`<div class="spacer"></div>`}
        ${meta ? html`<span class="meta">${meta}</span>` : nothing}
        ${buttons.length
          ? html`<div class="buttons">${buttons.map((b) => html`<tessera-chip .hass=${this.hass} .chip=${b}></tessera-chip>`)}</div>`
          : nothing}
      </ha-card>`;
  }
}
