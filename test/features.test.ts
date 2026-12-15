import { entity, fakeHass } from "./helpers/hass";
import { root, settle } from "./helpers/render";
import { TesseraProgressFeature, TesseraSegmentedFeature, TesseraSliderFeature, defaultProgressSource } from "../src/cards/tile-features";
import type { HomeAssistant } from "../src/shared/types";

afterEach(() => (document.body.innerHTML = ""));

/** Creates a feature the way HA's tile card does: config, hass and the tile's entity as context. */
async function feature(tag: string, config: Record<string, unknown>, hass: HomeAssistant, entityId: string) {
  const el = document.createElement(tag) as any;
  el.setConfig({ type: `custom:${tag}`, ...config });
  el.hass = hass;
  el.context = { entity_id: entityId };
  document.body.append(el);
  await settle(el);
  return el;
}

describe("tile card features", () => {
  it("are listed in HA's feature picker with a support check", () => {
    const types = (window.customCardFeatures ?? []).map((f) => f.type);
    expect(types).toEqual(expect.arrayContaining(["tessera-segmented-feature", "tessera-progress-feature", "tessera-slider-feature"]));
    const hass = fakeHass([entity("input_select.mode", "a", { options: ["a", "b"] }), entity("sensor.temp", "20"), entity("light.desk", "on", { brightness: 128 })]);
    expect(TesseraSegmentedFeature.isSupported(hass, { entity_id: "input_select.mode" })).toBe(true);
    expect(TesseraSegmentedFeature.isSupported(hass, { entity_id: "sensor.temp" })).toBe(false);
    expect(TesseraSliderFeature.isSupported(hass, { entity_id: "light.desk" })).toBe(true);
    expect(TesseraSliderFeature.isSupported(hass, { entity_id: "sensor.temp" })).toBe(false);
    expect(TesseraProgressFeature.isSupported(hass, { entity_id: "sensor.temp" })).toBe(true);
    expect(TesseraProgressFeature.isSupported(hass, { entity_id: "sensor.missing" })).toBe(false);
  });

  it("segmented: shows the tile entity's choices", async () => {
    const hass = fakeHass([entity("input_select.mode", "b", { options: ["a", "b", "c"] })]);
    const el = await feature("tessera-segmented-feature", {}, hass, "input_select.mode");
    const inner = root(el).querySelector("tessera-segmented") as any;
    const options = [...root(inner).querySelectorAll(".option")];
    expect(options.length).toBe(3);
    expect(options.find((o) => o.classList.contains("active"))?.textContent?.trim()).toBe("b");
  });

  it("progress: brightness by default for lights, with the value beside or inside the bar", async () => {
    expect(defaultProgressSource("light.desk")).toBe("brightness");
    expect(defaultProgressSource("timer.tea")).toBe("timer");
    expect(defaultProgressSource("sensor.x")).toBe("state");
    const hass = fakeHass([entity("light.desk", "on", { brightness: 128 })]);
    const el = await feature("tessera-progress-feature", { show_value: true }, hass, "light.desk");
    expect((root(el).querySelector(".bar") as HTMLElement).style.width).toBe("50%");
    expect(root(el).querySelector(".row > .value")?.textContent).toBe("50 %");
    const fill = await feature("tessera-progress-feature", { show_value: true, bar_style: "fill", color: "red" }, hass, "light.desk");
    expect(root(fill).querySelector(".track > .value")).not.toBeNull();
    expect(fill.style.getPropertyValue("--tsr-feature-tone")).toBe("var(--red-color)");
  });

  it("progress: scales a numeric state between min and max", async () => {
    const hass = fakeHass([entity("sensor.tank", "75")]);
    const el = await feature("tessera-progress-feature", { min: 50, max: 100 }, hass, "sensor.tank");
    expect((root(el).querySelector(".bar") as HTMLElement).style.width).toBe("50%");
  });

  it("slider: shows and sets the value, with − and + steps", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const hass = fakeHass([entity("input_number.level", "30", { min: 0, max: 100, step: 5, unit_of_measurement: "%" })]);
    const el = await feature("tessera-slider-feature", { step_buttons: true, show_value: true }, hass, "input_number.level");
    const input = root(el).querySelector("input") as HTMLInputElement;
    expect(input.value).toBe("30");
    expect(input.classList.contains("thick")).toBe(true);
    expect(input.style.getPropertyValue("--p")).toBe("30%");
    input.value = "40";
    input.dispatchEvent(new Event("change"));
    expect(hass.calls.at(-1)).toMatchObject({ domain: "input_number", service: "set_value", data: { entity_id: "input_number.level", value: 40 } });
    await settle(el);
    expect(root(el).querySelector(".value")?.textContent).toBe("40 %");
    (root(el).querySelectorAll(".step")[1] as HTMLElement).click();
    await settle(el);
    expect(root(el).querySelector(".value")?.textContent).toBe("45 %");
    vi.advanceTimersByTime(700);
    expect(hass.calls.at(-1)?.data?.value).toBe(45);
    vi.useRealTimers();
  });

  it("slider: drives light brightness in the thin style", async () => {
    const hass = fakeHass([entity("light.desk", "on", { brightness: 255 })]);
    const el = await feature("tessera-slider-feature", { slider_style: "thin" }, hass, "light.desk");
    const input = root(el).querySelector("input") as HTMLInputElement;
    expect(input.classList.contains("thick")).toBe(false);
    expect(input.value).toBe("100");
  });

  it("offer every option in their editors", () => {
    const check = (schema: unknown, keys: string[]) => {
      const text = JSON.stringify(schema);
      for (const key of keys) expect(text).toContain(`"${key}"`);
    };
    check(TesseraSegmentedFeature.getConfigForm().schema, ["entity", "attribute", "title", "layout", "show_icon", "show_label", "order", "exclude", "labels", "options", "style", "styles"]);
    check(TesseraProgressFeature.getConfigForm().schema, ["source", "entity", "attribute", "template", "min", "max", "bar_style", "height", "color", "reverse", "show_value", "style", "styles"]);
    check(TesseraSliderFeature.getConfigForm().schema, ["entity", "slider_style", "setpoint", "min", "max", "step", "color", "step_buttons", "show_value", "live_update", "style", "styles"]);
  });
});
