import { entity, fakeHass } from "./helpers/hass";
import { mount, root, settle } from "./helpers/render";
import { TesseraAlertBarCard, alertColor } from "../src/cards/alert-bar-card";
import type { HomeAssistant } from "../src/shared/types";

afterEach(() => (document.body.innerHTML = ""));

const $$ = (el: Element, sel: string) => [...root(el).querySelectorAll(sel)] as HTMLElement[];
const texts = (el: Element) => $$(el, ".text").map((t) => t.textContent);

const ALERTS = [
  {
    conditions: [{ condition: "state", entity: "binary_sensor.high", state: "on" }],
    icon: "mdi:water-alert",
    text: "Glucose high",
    severity: "error",
    action_label: "Open",
    dismissible: true,
    tap_action: { action: "navigate", navigation_path: "#glucose" },
  },
  {
    conditions: [{ condition: "state", entity: "calendar.home", state: "on" }],
    text: "Event today",
    color: "purple",
  },
];

const hassWith = (high: string, cal: string) => fakeHass([entity("binary_sensor.high", high), entity("calendar.home", cal)]);
const update = async (el: TesseraAlertBarCard, hass: HomeAssistant) => {
  el.hass = hass;
  await settle(el);
};

describe("alert bar card", () => {
  it("shows the alerts whose conditions hold, and hides when none do", async () => {
    const el = await mount<TesseraAlertBarCard>("tessera-alert-bar-card", { alerts: ALERTS }, hassWith("on", "off"));
    expect(texts(el)).toEqual(["Glucose high"]);
    expect(el.hidden).toBe(false);
    const alert = $$(el, ".alert")[0];
    expect(alert.style.getPropertyValue("--tsr-tone")).toBe("var(--error-color)");
    expect(root(el).querySelector(".action")?.textContent).toBe("Open");
    expect(root(el).querySelector(".alert > ha-icon")?.getAttribute("icon")).toBe("mdi:water-alert");
    await update(el, hassWith("on", "on"));
    expect(texts(el)).toEqual(["Glucose high", "Event today"]);
    await update(el, hassWith("off", "off"));
    expect(el.hidden).toBe(true);
  });

  it("runs the alert's tap action", async () => {
    const el = await mount<TesseraAlertBarCard>("tessera-alert-bar-card", { alerts: ALERTS }, hassWith("on", "off"));
    const fired: any[] = [];
    el.addEventListener("hass-action", (e) => fired.push((e as CustomEvent).detail));
    const alert = $$(el, ".alert")[0];
    alert.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    alert.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }));
    alert.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    expect(fired[0]?.config?.tap_action).toEqual({ action: "navigate", navigation_path: "#glucose" });
  });

  it("keeps a dismissed alert away until its conditions go false and true again", async () => {
    const el = await mount<TesseraAlertBarCard>("tessera-alert-bar-card", { alerts: ALERTS }, hassWith("on", "off"));
    (root(el).querySelector(".dismiss") as HTMLElement).click();
    await settle(el);
    expect(el.hidden).toBe(true);
    await update(el, hassWith("on", "off"));
    expect(el.hidden).toBe(true);
    await update(el, hassWith("off", "off"));
    await update(el, hassWith("on", "off"));
    expect(texts(el)).toEqual(["Glucose high"]);
  });

  it("limits stacked alerts and shows one at a time in the carousel", async () => {
    const stacked = await mount("tessera-alert-bar-card", { alerts: ALERTS, max_visible: 1 }, hassWith("on", "on"));
    expect(texts(stacked)).toEqual(["Glucose high"]);
    const carousel = await mount("tessera-alert-bar-card", { alerts: ALERTS, layout: "carousel" }, hassWith("on", "on"));
    expect(texts(carousel)).toEqual(["Glucose high"]);
    $$(carousel, ".dots button")[1].click();
    await settle(carousel);
    expect(texts(carousel)).toEqual(["Event today"]);
  });

  it("colours alerts by severity or their own colour, and can stick to the top", async () => {
    expect(alertColor({ severity: "warning" })).toBe("var(--warning-color)");
    expect(alertColor({})).toBe("var(--info-color)");
    expect(alertColor({ color: "purple" })).toBe("var(--purple-color)");
    const el = await mount("tessera-alert-bar-card", { alerts: ALERTS, sticky: true }, hassWith("on", "off"));
    expect(el.hasAttribute("sticky")).toBe(true);
  });

  it("offers every option in the visual editor", () => {
    const schema = JSON.stringify(TesseraAlertBarCard.getConfigForm().schema);
    for (const key of [
      "alerts", "conditions", "entity", "icon", "text", "severity", "color", "action_label", "dismissible", "tap_action", "hold_action",
      "double_tap_action", "layout", "sticky", "max_visible", "interval", "style", "styles", "strings",
    ]) {
      expect(schema).toContain(`"${key}"`);
    }
  });
});
