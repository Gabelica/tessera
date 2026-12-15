// Builders for the visual editor (`getConfigForm()` schemas) shared by every card.
import type { PartDefinition, StyleProp } from "./style";

/**
 * Builders for the visual editor. Every Tessera card describes its editor with HA's `getConfigForm()` schema
 * (the same `ha-form` HA's own cards use), so the editor needs no code of its own. These helpers keep the
 * common sections identical across cards.
 */

export type Schema = Record<string, unknown>;

/** What a card's `getConfigForm()` returns. */
export interface ConfigForm {
  schema: Schema[];
  computeLabel?: (schema: Schema) => string | undefined;
  computeHelper?: (schema: Schema) => string | undefined;
  assertConfig?: (config: Record<string, unknown>) => void;
}

const ACTION_KINDS = ["tap", "hold", "double_tap"] as const;

/** Editor labels for Tessera's own option names; HA's names fall back to a readable form of the key. */
const LABELS: Record<string, string> = {
  entity: "Entity",
  name: "Name",
  icon: "Icon",
  show_name: "Show name",
  show_icon: "Show icon",
  show_state: "Show state",
  show_entity_picture: "Show entity picture",
  state_content: "State content",
  color: "Colour",
  haptics: "Haptic feedback",
  styles: "Custom CSS (templates allowed)",
  strings: "Text overrides",
  background_color: "Background colour",
  background_opacity: "Background opacity (%)",
  blur: "Blur (px)",
  border_radius: "Corner radius (px)",
  border_color: "Border colour",
  border_width: "Border width (px)",
  box_shadow: "Shadow (CSS)",
  icon_size: "Icon size (px)",
  font_size: "Font size (px)",
  font_weight: "Font weight",
  tap_action: "Tap",
  hold_action: "Hold",
  double_tap_action: "Double tap",
  icon_tap_action: "Icon tap",
  icon_hold_action: "Icon hold",
  icon_double_tap_action: "Icon double tap",
  visibility: "Visibility",
};

/** A readable label for any schema entry: its own `label`, a known name, or the key with spaces. */
export function computeLabel(schema: Schema): string | undefined {
  if (typeof schema.label === "string") return schema.label;
  if (typeof schema.title === "string") return schema.title;
  const name = String(schema.name ?? "");
  if (LABELS[name]) return LABELS[name];
  if (!name) return undefined;
  const text = name.replace(/_/g, " ");
  return text[0].toUpperCase() + text.slice(1);
}

/** Helper texts shown under some fields. */
const HELPERS: Record<string, string> = {
  styles: "CSS added inside the card. Parts are listed in the documentation.",
  strings: "Replace the card's own English texts. Use {placeholder} where the text has one.",
  name: "Text or an HA template.",
  color: "An HA colour name or any CSS colour. Default: the entity's state colour.",
};

/** Helper text under a field, for the fields that need one. */
export function computeHelper(schema: Schema): string | undefined {
  return HELPERS[String(schema.name ?? "")];
}

/** Entity, name, icon and the show switches. */
export function contentSchema(options: { domains?: string[]; stateContent?: boolean } = {}): Schema[] {
  const entitySelector = options.domains ? { entity: { domain: options.domains } } : { entity: {} };
  const schema: Schema[] = [
    { name: "entity", selector: entitySelector },
    {
      type: "grid",
      name: "",
      schema: [
        { name: "name", selector: { text: {} } },
        { name: "icon", selector: { icon: {} }, context: { icon_entity: "entity" } },
      ],
    },
    {
      type: "grid",
      name: "",
      column_min_width: "120px",
      schema: [
        { name: "show_name", selector: { boolean: {} }, default: true },
        { name: "show_icon", selector: { boolean: {} }, default: true },
        { name: "show_state", selector: { boolean: {} }, default: true },
        { name: "show_entity_picture", selector: { boolean: {} }, default: false },
      ],
    },
  ];
  if (options.stateContent !== false) {
    schema.push({ name: "state_content", selector: { ui_state_content: {} }, context: { filter_entity: "entity" } });
  }
  schema.push({ name: "color", selector: { ui_color: { include_state: true, include_none: true } } });
  return schema;
}

/** One action field per gesture, for the card (`tap_action`) or with a prefix (`icon_tap_action`). */
export function actionFields(prefix = ""): Schema[] {
  return ACTION_KINDS.map((kind) => ({ name: `${prefix}${kind}_action`, selector: { ui_action: {} } }));
}

/** The "Interactions" section: card actions, icon actions, haptics. */
export function actionsSchema(options: { icon?: boolean } = {}): Schema {
  const schema: Schema[] = [...actionFields()];
  if (options.icon !== false) schema.push(...actionFields("icon_"));
  schema.push({ name: "haptics", selector: { boolean: {} }, default: true });
  return { type: "expandable", name: "", flatten: true, title: "Interactions", icon: "mdi:gesture-tap", schema };
}

const PROP_SELECTORS: Record<StyleProp, Schema> = {
  background_color: { ui_color: { include_none: true } },
  background_opacity: { number: { min: 0, max: 100, step: 1, mode: "slider", unit_of_measurement: "%" } },
  blur: { number: { min: 0, max: 60, step: 1, mode: "box", unit_of_measurement: "px" } },
  border_radius: { number: { min: 0, max: 100, step: 1, mode: "box", unit_of_measurement: "px" } },
  border_color: { ui_color: { include_none: true } },
  border_width: { number: { min: 0, max: 10, step: 1, mode: "box", unit_of_measurement: "px" } },
  box_shadow: { text: {} },
  color: { ui_color: { include_none: true } },
  icon_size: { number: { min: 8, max: 120, step: 1, mode: "box", unit_of_measurement: "px" } },
  font_size: { number: { min: 6, max: 120, step: 1, mode: "box", unit_of_measurement: "px" } },
  font_weight: { select: { mode: "dropdown", options: ["300", "400", "500", "600", "700", "800"] } },
};

/** Which style properties a part offers in the editor: those it has a fallback for (and opacity with colour). */
export function partProps(part: PartDefinition): StyleProp[] {
  const props = Object.keys(part.fallback) as StyleProp[];
  if (props.includes("background_color") && !props.includes("background_opacity")) props.splice(1, 0, "background_opacity");
  return props;
}

/** The "Style" section: one collapsed group per part (writes `style: { <part>: {...} }`), then `styles`. */
export function styleSchema(parts: readonly PartDefinition[]): Schema {
  return {
    type: "expandable",
    name: "",
    flatten: true,
    title: "Style",
    icon: "mdi:palette-outline",
    schema: [
      {
        type: "expandable",
        name: "style",
        title: "Parts",
        schema: parts.map((part) => ({
          type: "expandable",
          name: part.name,
          title: part.label,
          schema: [
            {
              type: "grid",
              name: "",
              schema: partProps(part).map((prop) => ({ name: prop, selector: PROP_SELECTORS[prop] })),
            },
          ],
        })),
      },
      { name: "styles", selector: { template: {} } },
    ],
  };
}

/** The "Texts" section for the card's own English strings. */
export function stringsSchema(defaults: Record<string, string>): Schema | undefined {
  const keys = Object.keys(defaults);
  if (keys.length === 0) return undefined;
  return {
    type: "expandable",
    name: "strings",
    title: "Texts",
    icon: "mdi:translate",
    schema: keys.map((key) => ({ name: key, label: defaults[key], selector: { text: {} } })),
  };
}

/** A full config form from a card's own sections plus the common ones. */
export function configForm(sections: (Schema | undefined)[], assertConfig?: ConfigForm["assertConfig"]): ConfigForm {
  return {
    schema: sections.filter((s): s is Schema => s !== undefined),
    computeLabel,
    computeHelper,
    assertConfig,
  };
}
