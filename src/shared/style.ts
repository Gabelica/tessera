// Per-part styles: the `style:` options, their CSS variables and the resolution order.
import { unsafeCSS, type CSSResult } from "lit";
import { computeCssColor } from "./colors";
import type { PartStyle } from "./types";

/** The style options a part can accept, and the CSS custom property name each one uses. */
export const STYLE_PROPS = {
  background_color: "background-color",
  background_opacity: "background-opacity",
  blur: "blur",
  border_radius: "border-radius",
  border_color: "border-color",
  border_width: "border-width",
  box_shadow: "box-shadow",
  color: "color",
  icon_size: "icon-size",
  font_size: "font-size",
  font_weight: "font-weight",
} as const satisfies Record<keyof PartStyle, string>;

/** A style option name, as written under a part in `style:`. */
export type StyleProp = keyof typeof STYLE_PROPS;

/**
 * One styleable part of a card. `fallback` gives, per property, the CSS value used when neither the card's
 * `style:` config nor a theme variable sets it; it should be an HA variable wherever HA has one.
 */
export interface PartDefinition {
  name: string;
  /** CSS selector of the part inside the card's shadow root. */
  selector: string;
  /** Short label for the visual editor. */
  label: string;
  fallback: Partial<Record<StyleProp, string>>;
}

/** Writes a part or property name the way CSS custom properties spell it (`tile_active` → `tile-active`). */
function cssName(name: string): string {
  return name.replace(/_/g, "-");
}

/**
 * The CSS value a part property resolves to, in Tessera's order: the card's own `style:` (set on the host as
 * `--tsr-<part>-<prop>`), then the card-specific theme variable `--tessera-<card>-<part>-<prop>`, then the fallback.
 */
export function partVar(card: string, part: string, prop: StyleProp, fallback: string): string {
  const p = cssName(part);
  const q = STYLE_PROPS[prop];
  return `var(--tsr-${p}-${q}, var(--tessera-${cssName(card)}-${p}-${q}, ${fallback}))`;
}

/** The CSS rules for every part of a card, generated from its parts table. */
export function partStyles(card: string, parts: readonly PartDefinition[]): CSSResult {
  const rules = parts.map((part) => {
    const v = (prop: StyleProp) => partVar(card, part.name, prop, part.fallback[prop] ?? "initial");
    const has = (prop: StyleProp) => part.fallback[prop] !== undefined;
    const decl: string[] = [];
    if (has("background_color")) {
      const opacity = partVar(card, part.name, "background_opacity", part.fallback.background_opacity ?? "100%");
      decl.push(`background: color-mix(in srgb, ${v("background_color")} ${opacity}, transparent);`);
    }
    if (has("blur")) decl.push(`backdrop-filter: ${v("blur")}; -webkit-backdrop-filter: ${v("blur")};`);
    if (has("border_radius")) decl.push(`border-radius: ${v("border_radius")};`);
    if (has("border_width") || has("border_color")) {
      decl.push(`border-style: solid; border-width: ${v("border_width")}; border-color: ${v("border_color")};`);
    }
    if (has("box_shadow")) decl.push(`box-shadow: ${v("box_shadow")};`);
    if (has("color")) decl.push(`color: ${v("color")};`);
    if (has("icon_size")) decl.push(`--mdc-icon-size: ${v("icon_size")};`);
    if (has("font_size")) decl.push(`font-size: ${v("font_size")};`);
    if (has("font_weight")) decl.push(`font-weight: ${v("font_weight")};`);
    return `${part.selector} { ${decl.join(" ")} }`;
  });
  return unsafeCSS(rules.join("\n"));
}

/** Converts one `style:` option value into the CSS value its custom property expects. */
export function styleValue(prop: StyleProp, value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  switch (prop) {
    case "background_color":
    case "border_color":
    case "color":
      return computeCssColor(String(value));
    case "background_opacity":
      return `${clamp(Number(value), 0, 100)}%`;
    case "blur":
      return Number(value) > 0 ? `blur(${Number(value)}px)` : "none";
    case "border_radius":
    case "border_width":
    case "icon_size":
    case "font_size":
      return typeof value === "number" ? `${value}px` : String(value);
    default:
      return String(value);
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(n) ? n : max));
}

/** The host custom properties for a card's `style:` config, as `--tsr-<part>-<prop>` → value. */
export function hostStyleVars(style: Record<string, PartStyle> | undefined): Record<string, string> {
  const vars: Record<string, string> = {};
  if (!style) return vars;
  for (const [part, options] of Object.entries(style)) {
    if (!options) continue;
    for (const prop of Object.keys(STYLE_PROPS) as StyleProp[]) {
      const value = styleValue(prop, options[prop]);
      if (value !== undefined) vars[`--tsr-${cssName(part)}-${STYLE_PROPS[prop]}`] = value;
    }
  }
  return vars;
}
