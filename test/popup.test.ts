import { entity, fakeHass } from "./helpers/hass";
import { mount, root, settle } from "./helpers/render";
import { TesseraPopupCard, autoOpenMet, normalizeHash } from "../src/cards/popup-card";

class TestCard extends HTMLElement {
  hass?: unknown;
  config?: Record<string, unknown>;
  setConfig(config: Record<string, unknown>) {
    this.config = config;
  }
}
customElements.define("test-card", TestCard);

const $ = (el: Element, sel: string) => root(el).querySelector(sel) as HTMLElement | null;
const navigate = async (el: Element, hash: string) => {
  history.pushState(null, "", `/dash/view${hash}`);
  window.dispatchEvent(new Event("location-changed"));
  await settle(el);
};

beforeEach(() => history.replaceState(null, "", "/dash/view"));
afterEach(() => (document.body.innerHTML = ""));

const CARDS = [{ type: "custom:test-card", text: "one" }, { type: "custom:test-card", text: "two" }];

describe("popup card", () => {
  it("is hidden until its hash is in the URL, then shows its cards with hass", async () => {
    const hass = fakeHass();
    const el = await mount<TesseraPopupCard>("tessera-popup-card", { hash: "#weather", title: "Weather", icon: "mdi:weather-cloudy", cards: CARDS }, hass);
    await settle(el);
    expect(el.hidden).toBe(true);
    expect($(el, "dialog")).toBeNull();
    await navigate(el, "#weather");
    expect(el.hidden).toBe(false);
    expect($(el, "dialog")).not.toBeNull();
    expect($(el, ".title")?.textContent).toBe("Weather");
    const children = root(el).querySelectorAll("test-card") as NodeListOf<TestCard>;
    expect(children.length).toBe(2);
    expect(children[1].config?.text).toBe("two");
    expect(children[0].hass).toBe(hass);
  });

  it("closes with the close button and takes the hash out of the URL", async () => {
    const el = await mount<TesseraPopupCard>("tessera-popup-card", { hash: "weather", cards: CARDS }, fakeHass());
    await navigate(el, "#weather");
    $(el, ".close")!.click();
    await settle(el);
    expect(el.hidden).toBe(true);
    expect(location.hash).toBe("");
  });

  it("closes when the hash leaves the URL (Back)", async () => {
    const el = await mount<TesseraPopupCard>("tessera-popup-card", { hash: "#a", cards: CARDS }, fakeHass());
    await navigate(el, "#a");
    await navigate(el, "");
    expect(el.hidden).toBe(true);
  });

  it("opens by itself while conditions hold, and stays closed after a dismissal until they hold again", async () => {
    const hass = fakeHass([entity("binary_sensor.high", "off")]);
    const config = { hash: "#alarm", cards: CARDS, auto_open: [{ condition: "state", entity: "binary_sensor.high", state: "on" }] };
    const el = await mount<TesseraPopupCard>("tessera-popup-card", config, hass);
    expect(el.hidden).toBe(true);
    const set = async (state: string) => {
      el.hass = { ...hass, states: { ...hass.states, "binary_sensor.high": entity("binary_sensor.high", state) } };
      await settle(el);
    };
    await set("on");
    expect(el.hidden).toBe(false);
    expect(location.hash).toBe("#alarm");
    el.close();
    await settle(el);
    await set("on");
    expect(el.hidden).toBe(true);
    await set("off");
    await set("on");
    expect(el.hidden).toBe(false);
  });

  it("reopens after reopen_after_dismiss minutes while the conditions still hold", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    const hass = fakeHass([entity("sensor.level", "15")]);
    const el = await mount<TesseraPopupCard>(
      "tessera-popup-card",
      { hash: "#g", cards: CARDS, auto_open: [{ condition: "numeric_state", entity: "sensor.level", above: 10 }], reopen_after_dismiss: 5 },
      hass,
    );
    expect(el.hidden).toBe(false);
    el.close();
    await settle(el);
    expect(el.hidden).toBe(true);
    vi.advanceTimersByTime(5 * 60_000 + 100);
    await settle(el);
    expect(el.hidden).toBe(false);
    vi.useRealTimers();
  });

  it("combines conditions with all or any", () => {
    const hass = fakeHass([entity("binary_sensor.a", "on"), entity("binary_sensor.b", "off")]);
    const auto_open = [
      { condition: "state" as const, entity: "binary_sensor.a", state: "on" },
      { condition: "state" as const, entity: "binary_sensor.b", state: "on" },
    ];
    expect(autoOpenMet(hass, { type: "x", auto_open })).toBe(false);
    expect(autoOpenMet(hass, { type: "x", auto_open, auto_open_mode: "any" })).toBe(true);
    expect(autoOpenMet(hass, { type: "x" })).toBe(false);
    expect(normalizeHash("x")).toBe("#x");
  });

  it("shows a placeholder with an Open button in edit mode", async () => {
    const el = await mount<TesseraPopupCard>("tessera-popup-card", { hash: "#w", title: "Weather", cards: CARDS }, fakeHass());
    el.editMode = true;
    await settle(el);
    expect(el.hidden).toBe(false);
    expect($(el, ".placeholder")?.textContent).toContain("2 cards");
    $(el, ".placeholder button")!.click();
    await settle(el);
    expect($(el, "dialog")).not.toBeNull();
  });

  it("closes after a card's action when asked, and styles the backdrop", async () => {
    const el = await mount<TesseraPopupCard>(
      "tessera-popup-card",
      { hash: "#w", cards: CARDS, close_after_action: true, backdrop_color: "black", backdrop_opacity: 40, backdrop_blur: 6 },
      fakeHass(),
    );
    expect(el.style.getPropertyValue("--tsr-backdrop-opacity")).toBe("40%");
    expect(el.style.getPropertyValue("--tsr-backdrop-blur")).toBe("blur(6px)");
    await navigate(el, "#w");
    root(el).querySelector("test-card")!.dispatchEvent(new CustomEvent("hass-action", { bubbles: true, composed: true, detail: {} }));
    await new Promise((r) => setTimeout(r, 5));
    await settle(el);
    expect(el.hidden).toBe(true);
  });

  it("offers every option in the visual editor", () => {
    const schema = JSON.stringify(TesseraPopupCard.getConfigForm().schema);
    for (const key of [
      "cards", "hash", "title", "icon", "sub_buttons", "size", "position", "auto_open", "auto_open_mode", "reopen_after_dismiss",
      "close_on_backdrop", "show_close_button", "close_after_action", "backdrop_color", "backdrop_opacity", "backdrop_blur", "style", "styles", "strings",
    ]) {
      expect(schema).toContain(`"${key}"`);
    }
  });

  it("edits cards with HA's stack editor and the rest with the form", async () => {
    class FakeStackEditor extends HTMLElement {
      config?: Record<string, unknown>;
      setConfig(c: Record<string, unknown>) {
        this.config = c;
      }
    }
    customElements.define("fake-stack-editor", FakeStackEditor);
    customElements.define(
      "hui-vertical-stack-card",
      class extends HTMLElement {
        static async getConfigElement() {
          return document.createElement("fake-stack-editor");
        }
      },
    );
    const editor = document.createElement("tessera-popup-card-editor") as any;
    editor.setConfig({ type: "custom:tessera-popup-card", hash: "#w", cards: [{ type: "markdown" }] });
    const changes: any[] = [];
    editor.addEventListener("config-changed", (e: CustomEvent) => changes.push(e.detail.config));
    document.body.append(editor);
    await new Promise((r) => setTimeout(r, 0));
    await editor.updateComplete;
    const stack = editor.shadowRoot.querySelector("fake-stack-editor") as FakeStackEditor;
    expect(stack.config).toEqual({ type: "vertical-stack", cards: [{ type: "markdown" }] });
    stack.dispatchEvent(new CustomEvent("config-changed", { bubbles: true, detail: { config: { type: "vertical-stack", cards: [{ type: "tile" }] } } }));
    expect(changes.at(-1)).toMatchObject({ hash: "#w", cards: [{ type: "tile" }] });
    const form = editor.shadowRoot.querySelector("ha-form");
    form.dispatchEvent(new CustomEvent("value-changed", { detail: { value: { hash: "#x" } } }));
    expect(changes.at(-1)).toMatchObject({ hash: "#x", cards: [{ type: "tile" }] });
    expect(JSON.stringify(form.schema)).not.toContain('"name":"cards"');
  });
});
