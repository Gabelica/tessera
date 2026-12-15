// The view badge `tessera-badge`: one chip in the view's badge row.
import { css, html, nothing } from "lit";
import { TesseraElement } from "../shared/base";
import { CHIP_PARTS, chipEntities, chipVisible, type ChipConfig } from "../shared/chip";
import { chipFormSchema } from "../shared/chip-editor";
import { configForm, styleSchema, type ConfigForm } from "../shared/editor";
import type { BaseCardConfig } from "../shared/types";

/** A badge is one chip; its chip type is `chip_type` because `type` names the badge itself. */
export type BadgeConfig = BaseCardConfig & Omit<ChipConfig, "type"> & { chip_type?: ChipConfig["type"] };

/** One chip in the view's badge row, configured like a chip of the chips card. */
export class TesseraBadge extends TesseraElement<BadgeConfig> {
  static override styles = css`
    :host {
      display: inline-flex;
    }
  `;

  static getConfigForm(): ConfigForm {
    return configForm([...chipFormSchema(), styleSchema(CHIP_PARTS)]);
  }

  static getStubConfig(_hass: unknown, entities: string[] = []): Partial<BadgeConfig> {
    return entities[0] ? { entity: entities[0] } : { type: "template", content: "{{ now().strftime('%H:%M') }}", icon: "mdi:clock-outline" };
  }

  protected override watchedEntities(): string[] {
    return chipEntities(this.config as ChipConfig);
  }

  protected override render() {
    const { type: _type, visibility: _visibility, chip_type, ...chip } = this.config!;
    if (!chipVisible(this.hass, this.config as ChipConfig)) return nothing;
    // `styles` and `style:` go to the chip, whose shadow root holds the parts.
    return html`<tessera-chip .hass=${this.hass} .chip=${{ ...chip, type: chip_type } as ChipConfig}></tessera-chip>`;
  }
}
