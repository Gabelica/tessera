import { entity, fakeHass } from "./helpers/hass";
import { mount, root, settle } from "./helpers/render";
import { TesseraSegmentedCard } from "../src/cards/segmented-card";
import { TesseraNumberListCard } from "../src/cards/number-list-card";
import { choiceSource } from "../src/shared/segmented";
import { numberInfo, snap, stepDecimals } from "../src/shared/number";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const inner = (el: Element) => root(el).querySelector("tessera-segmented") as HTMLElement;
const options = (el: Element) => [...root(inner(el)).querySelectorAll(".option")] as HTMLButtonElement[];

describe("segmented selector", () => {
  it("shows a vacuum's fan speeds with renamed labels, ordered and filtered", async () => {
    const hass = fakeHass([entity("vacuum.robot", "docked", { fan_speed_list: ["Silent", "Standard", "Strong", "Turbo", "Max"], fan_speed: "Standard" })]);
    const el = await mount(
      "tessera-segmented-card",
      { entity: "vacuum.robot", title: "Suction", labels: { Silent: "Quiet" }, exclude: ["Max"], order: ["Turbo"] },
      hass,
    );
    expect(root(inner(el)).querySelector(".title")?.textContent).toBe("Suction");
    expect(options(el).map((o) => o.textContent?.trim())).toEqual(["Turbo", "Quiet", "Standard", "Strong"]);
    expect(options(el).find((o) => o.classList.contains("active"))?.textContent?.trim()).toBe("Standard");
  });

  it("selects a choice, shows it at once and calls the domain's action", async () => {
    const hass = fakeHass([entity("input_select.season", "winter", { options: ["winter", "summer", "auto"] })]);
    const el = await mount("tessera-segmented-card", { entity: "input_select.season" }, hass);
    options(el)[1].click();
    await settle(el);
    expect(hass.calls).toEqual([{ domain: "input_select", service: "select_option", data: { entity_id: "input_select.season", option: "summer" }, target: undefined }]);
    expect(options(el)[1].classList.contains("active")).toBe(true);
  });

  it("goes back when HA does not confirm the choice", async () => {
    vi.useFakeTimers();
    const hass = fakeHass([entity("input_select.season", "winter", { options: ["winter", "summer"] })]);
    const el = await mount("tessera-segmented-card", { entity: "input_select.season" }, hass);
    options(el)[1].click();
    vi.advanceTimersByTime(5000);
    await settle(el);
    expect(options(el)[0].classList.contains("active")).toBe(true);
  });

  it("supports manual choices with their own active test and action", async () => {
    const hass = fakeHass([entity("switch.repeat", "off")]);
    const el = await mount(
      "tessera-segmented-card",
      {
        options: [
          { label: "×1", active: [{ condition: "state", entity: "switch.repeat", state: "off" }], tap_action: { action: "perform-action", perform_action: "switch.turn_off", target: { entity_id: "switch.repeat" } } },
          { label: "×2", active: [{ condition: "state", entity: "switch.repeat", state: "on" }], tap_action: { action: "perform-action", perform_action: "switch.turn_on", target: { entity_id: "switch.repeat" } } },
        ],
      },
      hass,
    );
    expect(options(el).map((o) => o.classList.contains("active"))).toEqual([true, false]);
    const events: any[] = [];
    document.body.addEventListener("hass-action", (e) => events.push((e as CustomEvent).detail));
    options(el)[1].click();
    expect(events.map((e) => e.config.tap_action.perform_action)).toEqual(["switch.turn_on"]);
  });

  it("finds choices for each supported domain", () => {
    expect(choiceSource(entity("climate.ac", "heat", { hvac_modes: ["off", "heat"] }))?.list).toEqual(["off", "heat"]);
    expect(choiceSource(entity("climate.ac", "heat", { fan_modes: ["low", "high"], fan_mode: "low" }), "fan_mode")?.current).toBe("low");
    expect(choiceSource(entity("media_player.tv", "on", { source_list: ["HDMI"], source: "HDMI" }))?.call("HDMI").service).toBe("select_source");
    expect(choiceSource(entity("light.x", "on"))).toBeUndefined();
  });

  it("offers every option in the visual editor", () => {
    const schema = JSON.stringify(TesseraSegmentedCard.getConfigForm().schema);
    for (const key of ["entity", "attribute", "options", "exclude", "order", "labels", "title", "show_icon", "show_label", "layout", "style", "styles"]) {
      expect(schema).toContain(`"${key}"`);
    }
  });
});

const num = (id: string, state: string, a: Record<string, unknown> = {}) => entity(id, state, { min: 15, max: 30, step: 0.5, unit_of_measurement: "°C", friendly_name: "Heat target", ...a });
const rows = (el: Element) => [...root(el).querySelectorAll(".row")] as HTMLElement[];

describe("number list", () => {
  it("draws a row per entity with its value, range and colour", async () => {
    const hass = fakeHass([num("input_number.heat", "21.5"), entity("light.desk", "on", { brightness: 128, rgb_color: [255, 0, 0] })]);
    const el = await mount("tessera-number-list-card", { title: "Thermostat", icon: "mdi:home-thermometer", entities: ["input_number.heat", { entity: "light.desk", name: "Desk" }] }, hass);
    expect(root(el).querySelector(".header .title")?.textContent).toBe("Thermostat");
    const [heat, desk] = rows(el);
    const slider = heat.querySelector("input") as HTMLInputElement;
    expect([slider.min, slider.max, slider.step, slider.value]).toEqual(["15", "30", "0.5", "21.5"]);
    expect(heat.querySelector(".value")?.textContent).toBe("21.5 °C");
    expect(heat.style.getPropertyValue("--tsr-row-color")).toBe("var(--primary-color)");
    expect(desk.querySelector(".value")?.textContent).toBe("50 %");
    expect(desk.style.getPropertyValue("--tsr-row-color")).toContain("255");
  });

  it("sends on release and shows the dragged value meanwhile", async () => {
    const hass = fakeHass([num("input_number.heat", "21")]);
    const el = await mount("tessera-number-list-card", { entities: ["input_number.heat"] }, hass);
    const slider = rows(el)[0].querySelector("input") as HTMLInputElement;
    slider.value = "24";
    slider.dispatchEvent(new Event("input"));
    await settle(el);
    expect(rows(el)[0].querySelector(".value")?.textContent).toBe("24.0 °C");
    expect(hass.calls).toEqual([]);
    slider.dispatchEvent(new Event("change"));
    expect(hass.calls[0]).toEqual({ domain: "input_number", service: "set_value", data: { entity_id: "input_number.heat", value: 24 }, target: undefined });
  });

  it("steps with − and + and sends once after the debounce", async () => {
    vi.useFakeTimers();
    const hass = fakeHass([num("input_number.heat", "21")]);
    const el = await mount("tessera-number-list-card", { entities: ["input_number.heat"], step_buttons: true }, hass);
    const plus = rows(el)[0].querySelectorAll(".step")[1] as HTMLButtonElement;
    plus.click();
    plus.click();
    vi.advanceTimersByTime(700);
    expect(hass.calls.map((c) => c.data.value)).toEqual([22]);
  });

  it("splits a heat_cool climate into low and high rows", async () => {
    const hass = fakeHass([entity("climate.ac", "heat_cool", { friendly_name: "AC", target_temp_low: 20, target_temp_high: 24, min_temp: 16, max_temp: 30, target_temp_step: 1 })]);
    const el = await mount("tessera-number-list-card", { entities: ["climate.ac"] }, hass);
    expect(rows(el).map((r) => r.querySelector(".label")?.textContent)).toEqual(["AC · low", "AC · high"]);
    const high = rows(el)[1].querySelector("input") as HTMLInputElement;
    high.value = "25";
    high.dispatchEvent(new Event("change"));
    expect(hass.calls[0].data).toEqual({ entity_id: "climate.ac", target_temp_low: 20, target_temp_high: 25 });
  });

  it("draws the selector on top", async () => {
    const hass = fakeHass([num("input_number.heat", "21"), entity("input_select.season", "winter", { options: ["winter", "summer"] })]);
    const el = await mount("tessera-number-list-card", { entities: ["input_number.heat"], selector: { entity: "input_select.season", labels: { winter: "Zima" } } }, hass);
    expect(options(el).map((o) => o.textContent?.trim())).toEqual(["Zima", "summer"]);
  });

  it("number helpers: values per domain, snapping and decimals", () => {
    expect(numberInfo(entity("cover.blind", "open", { current_position: 40 }))?.value).toBe(40);
    expect(numberInfo(entity("fan.f", "on", { percentage: 33, percentage_step: 33.33 }))?.call(0).service).toBe("turn_off");
    expect(snap(21.3, 15, 30, 0.5)).toBe(21.5);
    expect(snap(40, 15, 30, 0.5)).toBe(30);
    expect([stepDecimals(1), stepDecimals(0.5), stepDecimals(0.25)]).toEqual([0, 1, 2]);
  });

  it("offers every option in the visual editor", () => {
    const schema = JSON.stringify(TesseraNumberListCard.getConfigForm().schema);
    for (const key of ["title", "entities", "slider_style", "step_buttons", "color", "show_value", "value_position", "live_update", "selector", "setpoint", "style", "styles", "strings"]) {
      expect(schema).toContain(`"${key}"`);
    }
  });
});
