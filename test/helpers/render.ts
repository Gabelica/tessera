// Mounting cards in tests and waiting for nested renders.
import "./stubs";
import "../../src/tessera";
import type { HomeAssistant } from "../../src/shared/types";

/** Creates a card or badge by tag, configures it, attaches it and waits for its first render. */
export async function mount<T extends HTMLElement>(tag: string, config: Record<string, unknown>, hass: HomeAssistant): Promise<T> {
  const el = document.createElement(tag) as any;
  el.setConfig({ type: `custom:${tag}`, ...config });
  el.hass = hass;
  document.body.append(el);
  await settle(el);
  return el as T;
}

/** Waits until the element and every Tessera element inside it have rendered. */
export async function settle(el: any): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await el.updateComplete;
    const inner = [...(el.shadowRoot?.querySelectorAll("*") ?? [])].filter((n: any) => n.updateComplete);
    await Promise.all(inner.map((n: any) => settle(n)));
  }
}

/** The shadow root of an element, typed loosely for queries. */
export function root(el: Element): ShadowRoot {
  return (el as any).shadowRoot as ShadowRoot;
}
