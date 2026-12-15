import { entity, fakeHass } from "./helpers/hass";
import { mount, root, settle } from "./helpers/render";
import { TesseraGraphCard, matchStatus, resolveBounds } from "../src/cards/graph-card";
import { aggregate, bucketBy, bucketEdges } from "../src/shared/chart";

afterEach(() => (document.body.innerHTML = ""));

const glucose = (state: string) => entity("sensor.glucose", state, { unit_of_measurement: "mmol/L", friendly_name: "Glucose" });
const $ = (el: Element, sel: string) => root(el).querySelector(sel) as HTMLElement;
const $$ = (el: Element, sel: string) => [...root(el).querySelectorAll(sel)] as Element[];
const flush = async (el: Element) => {
  await new Promise((r) => setTimeout(r, 0));
  await settle(el);
};

const DOM_LIKE = {
  entities: ["sensor.glucose"],
  name: "Glucose",
  lower_bound: 2,
  upper_bound: "~16",
  color_thresholds: [
    { value: 0, color: "blue" },
    { value: 3.9, color: "green" },
    { value: 10, color: "red" },
  ],
  color_mode: "state",
  fill: "none",
  points: "last",
  x_axis_labels: true,
  bands: [{ name: "target", from: 3.9, to: 10, color: "green" }],
  grid_lines: { show: true, interval: 2 },
  status: [
    { label: "High", above: 10, color: "red" },
    { label: "Low", below: 3.9, color: "blue" },
    { label: "In range" },
  ],
};

describe("graph card", () => {
  it("draws the Dom glucose chart: value, status, band, grid lines, last point, axis labels", async () => {
    const hass = fakeHass([glucose("12.4")]);
    const now = Date.now() / 1000;
    hass.wsReply = () => ({ "sensor.glucose": [{ s: "6", lu: now - 20 * 3600 }, { s: "8", lu: now - 10 * 3600 }, { s: "12.4", lu: now - 600 }] });
    const el = await mount("tessera-graph-card", DOM_LIKE, hass);
    await flush(el);
    expect($(el, ".value").textContent).toBe("12.4");
    expect($(el, ".unit").textContent).toBe("mmol/L");
    expect($(el, ".status").textContent).toBe("High");
    expect(el.style.getPropertyValue("--tsr-status-color-auto")).toBe("var(--red-color)");
    expect($(el, "path.line").getAttribute("stroke")).toBe("var(--red-color)");
    expect($$(el, "rect").length).toBe(1);
    const texts = $$(el, "text").map((t) => t.textContent);
    expect(texts).toEqual(expect.arrayContaining(["10", "3.9", "24 h ago", "Now"]));
    // Grid lines every 2 from 2 to 16, without the band edges: 2, 4, 6, 8, 12, 14, 16.
    expect($$(el, "line[stroke-dasharray='1 4']").length).toBe(7);
    expect($$(el, "circle").length).toBe(1);
  });

  it("asks HA for history once with the window, and for statistics when set", async () => {
    const hass = fakeHass([glucose("5")]);
    const el = await mount("tessera-graph-card", { entities: ["sensor.glucose"], hours_to_show: 6 }, hass);
    await flush(el);
    expect(hass.ws.map((m) => m.type)).toEqual(["history/history_during_period"]);
    const el2 = await mount("tessera-graph-card", { entities: ["sensor.glucose"], source: "statistics", period: "hour", aggregate_func: "max" }, hass);
    await flush(el2);
    expect(hass.ws[1]).toMatchObject({ type: "recorder/statistics_during_period", period: "hour", types: ["max"] });
  });

  it("draws several series with a legend, and bars", async () => {
    const hass = fakeHass([entity("sensor.a", "1", { friendly_name: "A" }), entity("sensor.b", "2", { friendly_name: "B" })]);
    hass.wsReply = () => ({});
    const el = await mount("tessera-graph-card", { entities: ["sensor.a", { entity: "sensor.b", y_axis: "secondary" }] }, hass);
    await flush(el);
    expect($$(el, "path.line").length).toBe(2);
    expect($$(el, ".legend span").map((s) => s.textContent?.replace(/\s+/g, " ").trim())).toEqual(["A 1", "B 2"]);
    hass.wsReply = () => ({ "sensor.a": [{ s: "3", lu: Date.now() / 1000 - 6000 }] });
    const bars = await mount("tessera-graph-card", { entities: ["sensor.a"], chart_type: "bar", hours_to_show: 2, points_per_hour: 1 }, hass);
    await flush(bars);
    expect($$(bars, "rect[rx='2']").length).toBe(2);
  });

  it("maps binary states through state_map", async () => {
    const hass = fakeHass([entity("binary_sensor.door", "on", { friendly_name: "Door" })]);
    const el = await mount("tessera-graph-card", { entities: ["binary_sensor.door"], state_map: [{ value: "off", label: "Closed" }, { value: "on", label: "Open" }] }, hass);
    expect($(el, ".value").textContent).toBe("Open");
  });

  it("resolves fixed and soft bounds", () => {
    expect(resolveBounds(2, "~16", 4, 12)).toEqual({ min: 2, max: 16 });
    expect(resolveBounds(2, "~16", 4, 19)).toEqual({ min: 2, max: 19 });
    expect(resolveBounds(undefined, undefined, 5, 5)).toEqual({ min: 4.5, max: 5.5 });
  });

  it("matches status entries in order", () => {
    const s = DOM_LIKE.status;
    expect(matchStatus(s, 12, undefined, () => true)?.label).toBe("High");
    expect(matchStatus(s, 3, undefined, () => true)?.label).toBe("Low");
    expect(matchStatus(s, 6, undefined, () => true)?.label).toBe("In range");
  });

  it("buckets and aggregates points", () => {
    const pts = [{ t: 0, v: 1 }, { t: 10, v: 3 }, { t: 25, v: 10 }];
    const edges = [0, 20, 40, 60];
    expect(bucketBy(pts, edges, "avg")).toEqual([2, 10, 10]);
    expect(bucketBy(pts, edges, "sum")).toEqual([4, 10, 0]);
    expect(aggregate([1, 5, 3], "delta")).toBe(2);
    expect(bucketEdges(0, 3_600_000 * 2, "interval", 2)).toHaveLength(5);
  });

  it("offers every option in the visual editor", () => {
    const schema = JSON.stringify(TesseraGraphCard.getConfigForm().schema);
    for (const key of [
      "entities", "y_axis", "attribute", "fixed_value", "hours_to_show", "points_per_hour", "aggregate_func", "group_by", "source", "period",
      "update_interval", "chart_type", "line_width", "fill", "smoothing", "points", "height", "lower_bound", "upper_bound", "lower_bound_secondary",
      "upper_bound_secondary", "show_labels", "show_labels_secondary", "show_x_axis", "x_axis_labels", "color_thresholds",
      "color_thresholds_transition", "color_mode", "bands", "grid_lines", "interval", "show_extrema", "show_average", "show_legend", "state_map",
      "decimals", "status", "style", "styles", "strings",
    ]) {
      expect(schema).toContain(`"${key}"`);
    }
  });
});
