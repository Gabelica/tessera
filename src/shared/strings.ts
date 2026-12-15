// The library's own English strings with `strings:` overrides and `{placeholder}` values.
/**
 * Fills `{placeholder}` values into a string. Placeholders without a value are left as they are, so a user's
 * override with a typo shows the mistake instead of hiding text.
 */
export function format(text: string, values: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

/**
 * Looks up one of the library's own strings: the card's `strings:` override first, then the English default.
 */
export function localize(
  defaults: Record<string, string>,
  overrides: Record<string, string> | undefined,
  key: string,
  values?: Record<string, string | number>,
): string {
  const text = overrides?.[key] ?? defaults[key] ?? key;
  return format(text, values);
}
