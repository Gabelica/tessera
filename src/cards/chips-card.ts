// The chips card `tessera-chips-card`: a wrapping row of chips with an alignment.
import { css, html, nothing } from "lit";
import { TesseraElement } from "../shared/base";
import { CHIP_PARTS, chipEntities, chipVisible, type ChipConfig } from "../shared/chip";
import { chipListSchema } from "../shared/chip-editor";
import { configForm, styleSchema, type ConfigForm } from "../shared/editor";
import { partStyles, type PartDefinition } from "../shared/style";
import type { BaseCardConfig } from "../shared/types";

/** Config of `tessera-chips-card`. */
export interface ChipsCardConfig extends BaseCardConfig {
  chips: ChipConfig[];
  align?: "start" | "center" | "end" | "space-between";
}

/** Parts of the chips card itself; the chip parts apply to every chip in it. */
export const CHIPS_CARD_PARTS: readonly PartDefinition[] = [
  {
    name: "card",
    selector: "ha-card",
    label: "Card",
    fallback: { background_color: "transparent", blur: "none", border_width: "0px", border_color: "transparent", box_shadow: "none", border_radius: "var(--ha-card-border-radius, 12px)" },
  },
  ...CHIP_PARTS,
];

/** A row of chips (entity, text or button chips) that wraps when it does not fit. */
export class TesseraChipsCard extends TesseraElement<ChipsCardConfig> {
  static override styles = [
    css`
      ha-card {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        padding: 0;
        height: 100%;
        box-sizing: border-box;
      }
    `,
    partStyles("chips-card", CHIPS_CARD_PARTS.slice(0, 1)),
  ];

  static getConfigForm(): ConfigForm {
    return configForm([
      chipListSchema("chips", "Chips"),
      {
        name: "align",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "start", label: "Start" },
              { value: "center", label: "Center" },
              { value: "end", label: "End" },
              { value: "space-between", label: "Spread out" },
            ],
          },
        },
      },
      styleSchema(CHIPS_CARD_PARTS),
    ]);
  }

  static getStubConfig(_hass: unknown, entities: string[] = []): Partial<ChipsCardConfig> {
    return { chips: [{ type: "template", content: "{{ now().strftime('%H:%M') }}", icon: "mdi:clock-outline" }, ...entities.slice(0, 2).map((entity) => ({ entity }))] };
  }

  protected override normalizeConfig(config: ChipsCardConfig): ChipsCardConfig {
    if (!Array.isArray(config.chips)) config.chips = [];
    return config;
  }

  protected override watchedEntities(): string[] {
    return this.config!.chips.flatMap(chipEntities);
  }

  getCardSize(): number {
    return 1;
  }

  getGridOptions() {
    // "auto" so the card grows when its chips wrap onto more lines.
    return { columns: 12, rows: "auto" };
  }

  protected override render() {
    const c = this.config!;
    const chips = c.chips.filter((chip) => chipVisible(this.hass, chip));
    return html`${this.renderUserStyles()}
      <ha-card style="justify-content: ${c.align === "space-between" ? "space-between" : `flex-${c.align ?? "start"}`.replace("flex-center", "center")}">
        ${chips.length ? chips.map((chip) => html`<tessera-chip .hass=${this.hass} .chip=${chip}></tessera-chip>`) : nothing}
      </ha-card>`;
  }
}
