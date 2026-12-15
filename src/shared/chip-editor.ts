// Editor schema for chips, as a list (chips card, heading buttons) or one flat form (badge).
import { actionFields, type Schema } from "./editor";

const TYPE_OPTIONS = [
  { value: "entity", label: "Entity: icon and state" },
  { value: "template", label: "Text: any text or template" },
  { value: "button", label: "Button: icon with a count" },
];

/** The fields of one chip, as `object` selector fields (for chip lists) or as form entries (for the badge). */
export function chipFields(): Record<string, { selector: Schema; label?: string; required?: boolean }> {
  return {
    type: { label: "Type", selector: { select: { mode: "dropdown", options: TYPE_OPTIONS } } },
    entity: { label: "Entity", selector: { entity: {} } },
    content: { label: "Text (template chips)", selector: { template: {} } },
    icon: { label: "Icon", selector: { icon: {} } },
    name: { label: "Name", selector: { text: {} } },
    show_icon: { label: "Show icon", selector: { boolean: {} } },
    show_name: { label: "Show name", selector: { boolean: {} } },
    show_state: { label: "Show state", selector: { boolean: {} } },
    state_content: { label: "State content", selector: { ui_state_content: {} } },
    count: { label: "Count (entity ID or template, button chips)", selector: { text: {} } },
    shape: {
      label: "Shape",
      selector: { select: { mode: "dropdown", options: [{ value: "pill", label: "Pill" }, { value: "square", label: "Square" }] } },
    },
    show_background: { label: "Show background", selector: { boolean: {} } },
    color: { label: "Colour", selector: { ui_color: { include_state: true, include_none: true } } },
    color_conditions: {
      label: "Colour when",
      selector: {
        object: {
          multiple: true,
          label_field: "color",
          fields: {
            color: { label: "Colour", required: true, selector: { ui_color: {} } },
            conditions: { label: "Conditions", selector: { condition: {} } },
          },
        },
      },
    },
    tap_action: { label: "Tap", selector: { ui_action: {} } },
    hold_action: { label: "Hold", selector: { ui_action: {} } },
    double_tap_action: { label: "Double tap", selector: { ui_action: {} } },
    visibility: { label: "Visibility", selector: { condition: {} } },
    style: { label: "Style (parts chip, chip_active, icon, text, count)", selector: { object: {} } },
    styles: { label: "Custom CSS (templates allowed)", selector: { template: {} } },
  };
}

/** An editable list of chips, for `chips:` and the heading card's `buttons:`. */
export function chipListSchema(name: string, label: string): Schema {
  return {
    name,
    label,
    selector: { object: { multiple: true, reorder: true, label_field: "name", description_field: "entity", fields: chipFields() } },
  };
}

/**
 * One chip as a flat form (the badge). The badge's own `type` is its card type, so the chip type is written as
 * `chip_type` there.
 */
export function chipFormSchema(): Schema[] {
  const fields = chipFields();
  const plain = (keys: string[]) => keys.map((k) => ({ name: k, label: fields[k].label, selector: fields[k].selector }));
  return [
    { name: "chip_type", label: fields.type.label, selector: fields.type.selector },
    ...plain(["entity", "content"]),
    { type: "grid", name: "", schema: plain(["name", "icon"]) },
    { type: "grid", name: "", column_min_width: "120px", schema: plain(["show_icon", "show_name", "show_state", "shape"]) },
    ...plain(["state_content", "count", "color", "color_conditions"]),
    { type: "expandable", name: "", flatten: true, title: "Interactions", icon: "mdi:gesture-tap", schema: actionFields() },
  ];
}
