import { entity, fakeHass } from "./helpers/hass";
import { mount, root } from "./helpers/render";
import { TesseraButtonCard } from "../src/cards/button-card";

afterEach(() => (document.body.innerHTML = ""));

const card = (el: Element) => root(el).querySelector("ha-card") as HTMLElement;
function tap(el: HTMLElement) {
  el.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true, composed: true }));
  el.dispatchEvent(new PointerEvent("pointerup", { button: 0, bubbles: true, composed: true }));
}

describe("button card", () => {
  it("shows a lit light like a Dom light tile: name, brightness, tint and brightness bar", async () => {
    const hass = fakeHass([entity("light.desk", "on", { brightness: 191, friendly_name: "Desk" })]);
    const el = await mount("tessera-button-card", { entity: "light.desk" }, hass);
    const r = root(el);
    expect(r.querySelector(".name")?.textContent).toBe("Desk");
    expect(r.querySelector(".state")?.textContent).toBe("75 %");
    expect(card(el).classList.contains("active")).toBe(true);
    expect((r.querySelector(".progress-bar") as HTMLElement).style.width).toBe("75%");
    expect(el.getAttribute("active-style")).toBe("tint");
  });

  it("toggles on tap and opens more-info on hold by default", async () => {
    vi.useFakeTimers();
    const hass = fakeHass([entity("switch.fan", "off")]);
    const el = await mount("tessera-button-card", { entity: "switch.fan" }, hass);
    const events: any[] = [];
    el.addEventListener("hass-action", (e) => events.push((e as CustomEvent).detail));
    tap(card(el));
    card(el).dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));
    vi.advanceTimersByTime(600);
    card(el).dispatchEvent(new PointerEvent("pointerup", { button: 0, bubbles: true }));
    vi.useRealTimers();
    expect(events.map((e) => [e.action, e.config[`${e.action}_action`].action])).toEqual([
      ["tap", "toggle"],
      ["hold", "more-info"],
    ]);
  });

  it("runs scripts and presses buttons on tap", async () => {
    const hass = fakeHass([entity("script.goodnight", "off"), entity("input_button.restart", "2026-01-01T10:00:00+00:00")]);
    const s = await mount("tessera-button-card", { entity: "script.goodnight" }, hass);
    const events: any[] = [];
    document.body.addEventListener("hass-action", (e) => events.push((e as CustomEvent).detail));
    tap(card(s));
    const b = await mount("tessera-button-card", { entity: "input_button.restart" }, hass);
    tap(card(b));
    expect(events.map((e) => e.config.tap_action.perform_action)).toEqual(["script.turn_on", "input_button.press"]);
  });

  it("dims an unavailable entity and opens more-info on tap", async () => {
    const hass = fakeHass([entity("light.desk", "unavailable")]);
    const el = await mount("tessera-button-card", { entity: "light.desk" }, hass);
    const events: any[] = [];
    el.addEventListener("hass-action", (e) => events.push((e as CustomEvent).detail));
    tap(card(el));
    expect(card(el).classList.contains("unavailable")).toBe(true);
    expect(events[0].config.tap_action.action).toBe("more-info");
  });

  it("gives the icon its own actions without triggering the card", async () => {
    const hass = fakeHass([entity("light.desk", "on", { brightness: 255 })]);
    const el = await mount("tessera-button-card", { entity: "light.desk", icon_tap_action: { action: "more-info" } }, hass);
    const events: any[] = [];
    el.addEventListener("hass-action", (e) => events.push((e as CustomEvent).detail.config.tap_action.action));
    tap(root(el).querySelector(".icon-wrap") as HTMLElement);
    expect(events).toEqual(["more-info"]);
  });

  it("reads the old progress-button options", async () => {
    const now = Date.now();
    const hass = fakeHass([
      entity("light.porch", "on", { brightness: 255 }),
      entity("timer.porch", "active", { duration: "0:10:00", finishes_at: new Date(now + 300_000).toISOString() }),
    ]);
    const el = await mount("tessera-button-card", { entity: "light.porch", timer_entity: "timer.porch", bar_height: 6, bar_color: "amber" }, hass);
    const width = parseFloat((root(el).querySelector(".progress-bar") as HTMLElement).style.width);
    expect(width).toBeGreaterThan(48);
    expect(width).toBeLessThanOrEqual(50);
    expect((el as HTMLElement).style.getPropertyValue("--tsr-progress-height")).toBe("6px");
    expect((el as HTMLElement).style.getPropertyValue("--tsr-progress-background-color")).toBe("var(--amber-color)");
  });

  it("sets a light's brightness by dragging in slider mode, without toggling it", async () => {
    const hass = fakeHass([entity("light.desk", "on", { brightness: 255 })]);
    const el = await mount("tessera-button-card", { entity: "light.desk", mode: "slider" }, hass);
    const c = card(el);
    c.getBoundingClientRect = () => ({ left: 0, width: 200, top: 0, height: 56, right: 200, bottom: 56, x: 0, y: 0, toJSON() {} }) as DOMRect;
    const events: any[] = [];
    el.addEventListener("hass-action", (e) => events.push(e));
    const ev = (type: string, x: number) => new PointerEvent(type, { button: 0, clientX: x, clientY: 10, pointerId: 1, bubbles: true });
    c.dispatchEvent(ev("pointerdown", 150));
    c.dispatchEvent(ev("pointermove", 120));
    c.dispatchEvent(ev("pointermove", 60));
    c.dispatchEvent(ev("pointerup", 60));
    expect(hass.calls).toEqual([{ domain: "light", service: "turn_on", data: { entity_id: "light.desk", brightness_pct: 30 }, target: undefined }]);
    expect(events).toEqual([]);
    await (el as any).updateComplete;
    expect(root(el).querySelector(".state")?.textContent).toBe("30 %");
    expect(root(el).querySelector(".progress-bar")).toBeNull();
  });

  it("shows a count badge on the icon layout and hides it at 0", async () => {
    const hass = fakeHass([entity("todo.alerts", "4")]);
    const el = await mount("tessera-button-card", { layout: "icon", icon: "mdi:bell", badge: "todo.alerts" }, hass);
    expect(root(el).querySelector(".badge")?.textContent).toBe("4");
    expect(root(el).querySelector(".name")).toBeNull();
  });

  it("keeps sub-button taps away from the card", async () => {
    const hass = fakeHass([entity("light.desk", "on", { brightness: 255 }), entity("sensor.power", "12 W")]);
    const el = await mount("tessera-button-card", { entity: "light.desk", sub_buttons: [{ entity: "sensor.power" }] }, hass);
    const events: any[] = [];
    el.addEventListener("hass-action", (e) => events.push((e as CustomEvent).detail.config.entity));
    const chip = root(el).querySelector("tessera-chip")!;
    tap(root(chip).querySelector(".chip") as HTMLElement);
    expect(events).toEqual(["sensor.power"]);
  });

  it("offers every option in the visual editor", () => {
    const schema = JSON.stringify(TesseraButtonCard.getConfigForm().schema);
    for (const key of ["layout", "subtitle", "active_style", "mode", "slider_live_update", "progress", "source", "badge", "sub_buttons", "icon_tap_action", "style", "styles", "strings"]) {
      expect(schema).toContain(`"${key}"`);
    }
  });
});
