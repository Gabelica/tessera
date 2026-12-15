import { computeProgress, formatDuration, parseDuration, timerRemaining } from "../src/shared/progress";
import { sliderCall, sliderValue } from "../src/shared/slider";
import { entity, fakeHass } from "./helpers/hass";

const none = () => "";

describe("progress", () => {
  it("shows a light's brightness only while it is on", () => {
    const on = fakeHass([entity("light.a", "on", { brightness: 128 })]);
    expect(computeProgress(on, { source: "brightness" }, "light.a", none)).toEqual({ percent: 50, text: "50 %", ticking: false });
    const off = fakeHass([entity("light.a", "off")]);
    expect(computeProgress(off, { source: "brightness" }, "light.a", none)).toBeUndefined();
  });

  it("empties a running timer as time runs out and ticks", () => {
    const now = Date.parse("2026-01-01T12:00:00Z");
    const hass = fakeHass([entity("timer.porch", "active", { duration: "0:10:00", finishes_at: "2026-01-01T12:02:30Z" })]);
    expect(computeProgress(hass, { source: "timer", entity: "timer.porch" }, undefined, none, now)).toEqual({ percent: 25, text: "2:30", ticking: true });
    expect(computeProgress(hass, { source: "timer", entity: "timer.porch", reverse: true }, undefined, none, now)?.percent).toBe(75);
  });

  it("reads a paused timer's remaining time and hides an idle one", () => {
    expect(timerRemaining(entity("timer.a", "paused", { remaining: "0:01:05" }))).toBe(65);
    const idle = fakeHass([entity("timer.a", "idle", { duration: "0:10:00" })]);
    expect(computeProgress(idle, { source: "timer" }, "timer.a", none)).toBeUndefined();
  });

  it("scales a numeric state or attribute between min and max", () => {
    const hass = fakeHass([entity("sensor.tank", "30", { level: 75 })]);
    expect(computeProgress(hass, { source: "state", min: 20, max: 40 }, "sensor.tank", none)?.percent).toBe(50);
    expect(computeProgress(hass, { source: "attribute", attribute: "level" }, "sensor.tank", none)?.percent).toBe(75);
  });

  it("waits for a template to render before showing anything", () => {
    const hass = fakeHass();
    expect(computeProgress(hass, { source: "template", template: "{{ 40 }}" }, undefined, () => "")).toBeUndefined();
    expect(computeProgress(hass, { source: "template", template: "{{ 40 }}" }, undefined, () => "40")?.percent).toBe(40);
  });

  it("parses and formats durations", () => {
    expect(parseDuration("1:02:03")).toBe(3723);
    expect(formatDuration(3723)).toBe("1:02:03");
    expect(formatDuration(65)).toBe("1:05");
  });
});

describe("slider values", () => {
  it("maps each domain to 0 to 100 and back to the right action", () => {
    const light = entity("light.a", "on", { brightness: 255 });
    expect(sliderValue(light)).toBe(100);
    expect(sliderCall(light, 40)).toEqual({ domain: "light", service: "turn_on", data: { entity_id: "light.a", brightness_pct: 40 } });
    expect(sliderCall(light, 0).service).toBe("turn_off");
    const cover = entity("cover.a", "open", { current_position: 60 });
    expect(sliderValue(cover)).toBe(60);
    expect(sliderCall(cover, 10).data).toEqual({ entity_id: "cover.a", position: 10 });
    const vol = entity("media_player.a", "playing", { volume_level: 0.25 });
    expect(sliderValue(vol)).toBe(25);
    expect(sliderCall(vol, 50).data.volume_level).toBe(0.5);
  });

  it("scales number entities to their range and step", () => {
    const n = entity("input_number.t", "20", { min: 16, max: 30, step: 0.5 });
    expect(sliderValue(n)).toBe(29);
    expect(sliderCall(n, 50).data.value).toBe(23);
  });
});
