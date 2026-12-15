import { entity, fakeHass } from "./helpers/hass";
import { mount, root, settle } from "./helpers/render";
import { TesseraSensorCard } from "../src/cards/sensor-card";
import { bucket, linePath, thresholdColor } from "../src/shared/chart";
import { trendDirection, valueAt } from "../src/shared/history";

afterEach(() => (document.body.innerHTML = ""));

const temp = (state: string) => entity("sensor.room_temperature", state, { unit_of_measurement: "°C", friendly_name: "Room" });
const humidity = entity("sensor.room_humidity", "45 %");

describe("sensor card", () => {
  it("shows the room tile: icon, name, value and secondary values", async () => {
    const hass = fakeHass([temp("21.5"), humidity]);
    const el = await mount("tessera-sensor-card", { entity: "sensor.room_temperature", name: "Living room", icon: "mdi:sofa-outline", secondary_entities: ["sensor.room_humidity"] }, hass);
    const r = root(el);
    expect(r.querySelector(".name")?.textContent).toBe("Living room");
    expect(r.querySelector(".value")?.textContent).toBe("21.5");
    expect(r.querySelector(".secondary")?.textContent).toBe("45 %");
    expect((r.querySelector("ha-icon.icon") as any).icon).toBe("mdi:sofa-outline");
    expect(hass.ws).toEqual([]);
  });

  it("formats with decimals and unit, and shows a dash when unavailable", async () => {
    const hass = fakeHass([temp("21.456")]);
    const el = await mount("tessera-sensor-card", { entity: "sensor.room_temperature", decimals: 1 }, hass);
    expect(root(el).querySelector(".value")?.textContent).toBe("21.5 °C");
    (el as any).hass = { ...hass, states: { "sensor.room_temperature": temp("unavailable") } };
    await settle(el);
    expect(root(el).querySelector(".value")?.textContent).toBe("—");
  });

  it("redraws when HA swaps in its loaded formatters", async () => {
    const hass = fakeHass([temp("21.5")]);
    const el = await mount("tessera-sensor-card", { entity: "sensor.room_temperature" }, hass);
    (el as any).hass = { ...hass, formatEntityState: (e: any) => `${e.state} ${e.attributes.unit_of_measurement}` };
    await settle(el);
    expect(root(el).querySelector(".value")?.textContent).toBe("21.5 °C");
  });

  it("opens more-info on tap by default", async () => {
    const hass = fakeHass([temp("20")]);
    const el = await mount("tessera-sensor-card", { entity: "sensor.room_temperature" }, hass);
    const events: any[] = [];
    el.addEventListener("hass-action", (e) => events.push((e as CustomEvent).detail));
    const card = root(el).querySelector("ha-card")!;
    card.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));
    card.dispatchEvent(new PointerEvent("pointerup", { button: 0, bubbles: true }));
    expect(events[0].config.tap_action.action).toBe("more-info");
  });

  it("colours the value from color_thresholds", async () => {
    const hass = fakeHass([temp("26")]);
    const el = await mount("tessera-sensor-card", { entity: "sensor.room_temperature", color_thresholds: [{ value: 0, color: "blue" }, { value: 25, color: "red" }] }, hass);
    expect(el.style.getPropertyValue("--tsr-value-color-auto")).toBe("var(--red-color)");
  });

  it("loads history for the trend and sparkline, and statistics for min and max", async () => {
    const hass = fakeHass([temp("22")]);
    const now = Date.now() / 1000;
    hass.wsReply = (m) =>
      m.type === "history/history_during_period"
        ? { "sensor.room_temperature": [{ s: "20", lu: now - 7200 }, { s: "21", lu: now - 1800 }] }
        : { "sensor.room_temperature": [{ start: 0, min: 18.4, max: 21.9 }, { start: 1, min: 19, max: 23.1 }] };
    const el = await mount("tessera-sensor-card", { entity: "sensor.room_temperature", trend: true, sparkline: { show: true }, min_max: true }, hass);
    await new Promise((r) => setTimeout(r, 0));
    await settle(el);
    const r = root(el);
    expect(hass.ws.map((m) => m.type).sort()).toEqual(["history/history_during_period", "recorder/statistics_during_period"]);
    expect((r.querySelector(".trend") as any).icon).toBe("mdi:arrow-top-right");
    expect(r.querySelector(".sparkline path.line")?.getAttribute("d")).toMatch(/^M0,/);
    expect(r.querySelector(".min-max")?.textContent?.replace(/\s+/g, " ").trim()).toBe("Max 23.1 °C Min 18.4 °C");
  });

  it("is one grid row unless the sparkline sits under the value", () => {
    const el = new TesseraSensorCard();
    el.setConfig({ type: "custom:tessera-sensor-card", entity: "sensor.x" });
    expect(el.getGridOptions().rows).toBe(1);
    el.setConfig({ type: "custom:tessera-sensor-card", entity: "sensor.x", sparkline: { show: true } });
    expect(el.getGridOptions().rows).toBe("auto");
  });

  it("offers every option in the visual editor", () => {
    const schema = JSON.stringify(TesseraSensorCard.getConfigForm().schema);
    for (const key of ["secondary_entities", "decimals", "unit", "trend", "period", "threshold", "sparkline", "hours", "position", "line_width", "fill", "min_max", "color_thresholds", "tap_action", "style", "styles", "strings"]) {
      expect(schema).toContain(`"${key}"`);
    }
  });
});

describe("chart and history helpers", () => {
  it("averages points into buckets and carries values over empty ones", () => {
    const pts = [{ t: 0, v: 1 }, { t: 10, v: 3 }, { t: 40, v: 5 }];
    expect(bucket(pts, 0, 60, 3)).toEqual([2, 2, 5]);
  });

  it("draws a line inside the box", () => {
    const d = linePath([0, 10], 100, 20, 0, 10);
    expect(d).toBe("M0,20L50,10L100,0");
  });

  it("finds the value at a time and the trend", () => {
    const pts = [{ t: 0, v: 20 }, { t: 100, v: 21 }];
    expect(valueAt(pts, 50)).toBe(20);
    expect(trendDirection(pts, 22, 1 / 36, 0.1, 150)).toBe("up");
    expect(trendDirection(pts, 21.05, 0, 0.1, 150)).toBe("flat");
  });

  it("picks the threshold colour from its value upward", () => {
    const t = [{ value: 10, color: "red" }, { value: 3.9, color: "green" }];
    expect(thresholdColor(t, 2)).toBe("green");
    expect(thresholdColor(t, 5)).toBe("green");
    expect(thresholdColor(t, 12)).toBe("red");
  });
});
