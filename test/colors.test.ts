import { computeCssColor, isActive, stateColor, withOpacity } from "../src/shared/colors";
import { entity } from "./helpers/hass";

describe("state colours", () => {
  it("follows HA's lookup chain for an active entity", () => {
    expect(stateColor(entity("switch.a", "on"))).toBe(
      "var(--state-switch-on-color, var(--state-switch-active-color, var(--state-active-color, var(--primary-color))))",
    );
  });

  it("puts the device class first when there is one", () => {
    expect(stateColor(entity("binary_sensor.door", "on", { device_class: "door" }))).toMatch(
      /^var\(--state-binary_sensor-door-on-color, var\(--state-binary_sensor-on-color/,
    );
  });

  it("uses a light's own colour when it is on", () => {
    expect(stateColor(entity("light.a", "on", { rgb_color: [255, 192, 112] }))).toBe("rgb(255, 192, 112)");
  });

  it("uses HA's unavailable colour", () => {
    expect(stateColor(entity("light.a", "unavailable"))).toBe("var(--state-unavailable-color)");
  });

  it("knows active states per domain", () => {
    expect(isActive(entity("climate.ac", "heat"))).toBe(true);
    expect(isActive(entity("climate.ac", "off"))).toBe(false);
    expect(isActive(entity("media_player.p", "playing"))).toBe(true);
    expect(isActive(entity("sensor.t", "21"))).toBe(false);
  });
});

describe("colour helpers", () => {
  it("maps names and builds color-mix", () => {
    expect(computeCssColor("amber")).toBe("var(--amber-color)");
    expect(withOpacity("red", 40)).toBe("color-mix(in srgb, red 40%, transparent)");
  });
});
