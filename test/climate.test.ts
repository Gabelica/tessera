import { entity, fakeHass } from "./helpers/hass";
import { mount, root, settle } from "./helpers/render";
import { TesseraClimateCard } from "../src/cards/climate-card";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const ac = (state = "heat", extra: Record<string, unknown> = {}) =>
  entity("climate.living_room", state, {
    friendly_name: "AC",
    hvac_modes: ["off", "heat", "cool", "auto"],
    temperature: 25,
    current_temperature: 24.5,
    min_temp: 16,
    max_temp: 30,
    target_temp_step: 1,
    supported_features: 1 | 128 | 256,
    ...extra,
  });
const $ = (el: Element, sel: string) => root(el).querySelector(sel) as HTMLElement;
const $$ = (el: Element, sel: string) => [...root(el).querySelectorAll(sel)] as HTMLElement[];

describe("climate card", () => {
  it("draws the panel preset: header with power, target well, mode buttons", async () => {
    const hass = fakeHass([ac()]);
    const el = await mount("tessera-climate-card", { entity: "climate.living_room", name: "Klima" }, hass);
    expect($(el, ".header .name").textContent).toBe("Klima");
    expect($(el, ".power").getAttribute("aria-pressed")).toBe("true");
    expect($(el, ".target.well .value").textContent).toBe("25°C");
    expect($$(el, ".mode").map((b) => b.getAttribute("aria-label"))).toEqual(["heat", "cool", "auto"]);
    expect($(el, ".mode.active").getAttribute("aria-label")).toBe("heat");
  });

  it("sends several + taps as one change after the debounce and shows the pending value", async () => {
    vi.useFakeTimers();
    const hass = fakeHass([ac()]);
    const el = await mount("tessera-climate-card", { entity: "climate.living_room" }, hass);
    const plus = $$(el, ".step")[1];
    plus.click();
    plus.click();
    await settle(el);
    expect($(el, ".value").textContent).toBe("27°C");
    expect(hass.calls).toEqual([]);
    vi.advanceTimersByTime(700);
    expect(hass.calls).toEqual([{ domain: "climate", service: "set_temperature", data: { entity_id: "climate.living_room", temperature: 27 }, target: undefined }]);
  });

  it("keeps the target within the entity's range", async () => {
    vi.useFakeTimers();
    const hass = fakeHass([ac("heat", { temperature: 30 })]);
    const el = await mount("tessera-climate-card", { entity: "climate.living_room" }, hass);
    $$(el, ".step")[1].click();
    vi.advanceTimersByTime(700);
    expect(hass.calls[0].data.temperature).toBe(30);
  });

  it("shows low and high setpoints for heat_cool", async () => {
    vi.useFakeTimers();
    const hass = fakeHass([ac("heat_cool", { temperature: null, target_temp_low: 20, target_temp_high: 24, hvac_modes: ["off", "heat_cool"] })]);
    const el = await mount("tessera-climate-card", { entity: "climate.living_room" }, hass);
    expect($$(el, ".value").map((v) => v.textContent)).toEqual(["20°C", "24°C"]);
    $$(el, ".step")[0].click(); // low −
    vi.advanceTimersByTime(700);
    expect(hass.calls[0].data).toEqual({ entity_id: "climate.living_room", target_temp_low: 19, target_temp_high: 24 });
  });

  it("sets the mode and turns off through turn_off", async () => {
    const hass = fakeHass([ac()]);
    const el = await mount("tessera-climate-card", { entity: "climate.living_room" }, hass);
    $$(el, ".mode")[1].click();
    $(el, ".power").click();
    expect(hass.calls.map((c) => c.service)).toEqual(["set_hvac_mode", "turn_off"]);
    expect(hass.calls[0].data.hvac_mode).toBe("cool");
  });

  it("hides the power button when the entity has no off mode", async () => {
    const hass = fakeHass([ac("heat", { hvac_modes: ["heat", "cool"] })]);
    const el = await mount("tessera-climate-card", { entity: "climate.living_room" }, hass);
    expect($(el, ".power")).toBeNull();
  });

  it("draws the compact preset: power row with a mode dropdown, controls hidden while off", async () => {
    const hass = fakeHass([ac("off")]);
    const el = await mount("tessera-climate-card", { entity: "climate.living_room", preset: "compact" }, hass);
    expect($(el, ".power-row")).not.toBeNull();
    expect(($(el, ".power-row select") as HTMLSelectElement).value).toBe("off");
    expect($(el, ".target")).toBeNull();
    (el as any).hass = { ...hass, states: { "climate.living_room": ac("cool") } };
    await settle(el);
    expect($(el, ".power-row").classList.contains("on")).toBe(true);
    expect($(el, ".target.pill")).not.toBeNull();
  });

  it("draws room tiles with the sensor card", async () => {
    const hass = fakeHass([ac(), entity("sensor.room_temperature", "21.5"), entity("sensor.room_humidity", "40")]);
    const el = await mount(
      "tessera-climate-card",
      { entity: "climate.living_room", sensors: [{ entity: "sensor.room_temperature", name: "Room", secondary_entities: ["sensor.room_humidity"] }] },
      hass,
    );
    const tile = $(el, "tessera-sensor-card");
    expect(root(tile).querySelector(".name")?.textContent).toBe("Room");
    expect(root(tile).querySelector(".secondary")?.textContent).toBe("40");
  });

  it("dims and disables controls when unavailable", async () => {
    const hass = fakeHass([ac("unavailable")]);
    const el = await mount("tessera-climate-card", { entity: "climate.living_room" }, hass);
    expect($(el, "ha-card").classList.contains("unavailable")).toBe(true);
    expect(($$(el, ".step")[0] as HTMLButtonElement).disabled).toBe(true);
  });

  it("offers every option in the visual editor", () => {
    const schema = JSON.stringify(TesseraClimateCard.getConfigForm().schema);
    for (const key of ["preset", "sections", "header", "power_button", "show_state", "power_row", "show_mode_dropdown", "target", "step", "debounce", "unit", "dual", "show_current", "modes", "list", "extra_controls", "hide_controls_when_off", "sensors", "style", "styles", "strings"]) {
      expect(schema).toContain(`"${key}"`);
    }
  });
});
