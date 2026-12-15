// Registering elements with the browser and with HA's card and badge pickers.
/** What HA's card and badge pickers show for a Tessera element. */
export interface PickerEntry {
  name: string;
  description: string;
  preview?: boolean;
  documentationURL?: string;
}

const DOCS = "https://github.com/Gabelica/tessera";

declare global {
  interface Window {
    customCards?: Array<Record<string, unknown>>;
    customBadges?: Array<Record<string, unknown>>;
    customCardFeatures?: Array<Record<string, unknown>>;
  }
}

function define(tag: string, element: CustomElementConstructor): boolean {
  if (customElements.get(tag)) return false;
  customElements.define(tag, element);
  return true;
}

/** Defines a card element and lists it in HA's card picker. */
export function registerCard(tag: string, element: CustomElementConstructor, entry: PickerEntry): void {
  if (!define(tag, element)) return;
  window.customCards = window.customCards ?? [];
  window.customCards.push({ type: tag, preview: true, documentationURL: DOCS, ...entry });
}

/** Defines a badge element and lists it in HA's badge picker. */
export function registerBadge(tag: string, element: CustomElementConstructor, entry: PickerEntry): void {
  if (!define(tag, element)) return;
  window.customBadges = window.customBadges ?? [];
  window.customBadges.push({ type: tag, preview: true, documentationURL: DOCS, ...entry });
}

/** Defines a helper element that is no card (editors, shared components). */
export function registerElement(tag: string, element: CustomElementConstructor): void {
  define(tag, element);
}

/** Defines a tile card feature and lists it in HA's feature picker. */
export function registerFeature(
  tag: string,
  element: CustomElementConstructor & { isSupported?: (hass: never, context: never) => boolean },
  name: string,
): void {
  if (!define(tag, element)) return;
  window.customCardFeatures = window.customCardFeatures ?? [];
  window.customCardFeatures.push({ type: tag, name, configurable: true, isSupported: element.isSupported });
}
