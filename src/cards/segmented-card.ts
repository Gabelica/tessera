// The segmented card `tessera-segmented-card`: one segmented selector (title and labelled choices) as a card.
import { css, html } from "lit";
import { TesseraElement } from "../shared/base";
import { actionsSchema, configForm, styleSchema, type ConfigForm, type Schema } from "../shared/editor";
import { SEGMENT_PARTS, segmentedEntities, type SegmentedConfig } from "../shared/segmented";
import { partStyles, type PartDefinition } from "../shared/style";
import type { BaseCardConfig } from "../shared/types";

/** Config of `tessera-segmented-card`: the selector's options plus the common card options. */
export type SegmentedCardConfig = BaseCardConfig & SegmentedConfig;

/** Style parts of the segmented card. The segment parts style the selector inside it. */
export const SEGMENTED_CARD_PARTS: readonly PartDefinition[] = [
  {
    name: "card",
    selector: "ha-card",
    label: "Card",
    fallback: { background_color: "transparent", blur: "none", border_width: "0px", border_color: "transparent", box_shadow: "none", border_radius: "var(--ha-card-border-radius, 12px)" },
  },
  ...SEGMENT_PARTS,
];

/** The editor fields of a segmented selector, shared with the number list's `selector:`. */
export function segmentedSchema(): Schema[] {
  return [
    { name: "entity", selector: { entity: { domain: ["select", "input_select", "vacuum", "climate", "media_player", "fan", "water_heater", "humidifier"] } } },
    {
      type: "grid",
      name: "",
      schema: [
        { name: "title", selector: { template: {} } },
        {
          name: "attribute",
          label: "Climate attribute",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "hvac_mode", label: "HVAC mode" },
                { value: "fan_mode", label: "Fan mode" },
                { value: "preset_mode", label: "Preset" },
                { value: "swing_mode", label: "Swing mode" },
              ],
            },
          },
        },
        { name: "layout", selector: { select: { mode: "dropdown", options: [{ value: "fit", label: "Fit the choices" }, { value: "fill", label: "Fill the width" }] } } },
        { name: "show_icon", selector: { boolean: {} } },
        { name: "show_label", selector: { boolean: {} } },
      ],
    },
    { name: "order", selector: { text: { multiple: true } } },
    { name: "exclude", selector: { text: { multiple: true } } },
    { name: "labels", label: "Labels (value: label)", selector: { object: {} } },
    {
      name: "options",
      label: "Manual choices",
      selector: {
        object: {
          multiple: true,
          reorder: true,
          label_field: "label",
          fields: {
            value: { label: "Entity value", selector: { text: {} } },
            label: { label: "Label (template allowed)", selector: { template: {} } },
            icon: { label: "Icon", selector: { icon: {} } },
            active: { label: "Active when (conditions or template)", selector: { object: {} } },
            tap_action: { label: "Tap", selector: { ui_action: {} } },
          },
        },
      },
    },
  ];
}

/** A segmented selector as a card: a title over labelled choices, the active one filled. */
export class TesseraSegmentedCard extends TesseraElement<SegmentedCardConfig> {
  static override styles = [
    css`
      ha-card {
        padding: 4px 0;
        box-sizing: border-box;
        height: 100%;
      }
    `,
    partStyles("segmented-card", SEGMENTED_CARD_PARTS.slice(0, 1)),
  ];

  static getConfigForm(): ConfigForm {
    return configForm([...segmentedSchema(), actionsSchema({ icon: false }), styleSchema(SEGMENTED_CARD_PARTS)]);
  }

  static getStubConfig(_hass: unknown, entities: string[] = []): Partial<SegmentedCardConfig> {
    const entity = entities.find((e) => e.startsWith("input_select.") || e.startsWith("select."));
    return entity ? { entity } : {};
  }

  protected override watchedEntities(): string[] {
    return segmentedEntities(this.config);
  }

  getCardSize(): number {
    return this.config?.title ? 2 : 1;
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 3 };
  }

  protected override render() {
    const { type: _type, style: _style, styles: _styles, ...segment } = this.config!;
    return html`${this.renderUserStyles()}
      <ha-card><tessera-segmented .hass=${this.hass} .segment=${segment}></tessera-segmented></ha-card>`;
  }
}
