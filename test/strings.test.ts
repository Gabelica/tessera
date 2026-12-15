import { format, localize } from "../src/shared/strings";

describe("strings", () => {
  it("fills placeholders and leaves unknown ones visible", () => {
    expect(format("{count} on", { count: 2 })).toBe("2 on");
    expect(format("{cuont} on", { count: 2 })).toBe("{cuont} on");
  });

  it("prefers the card's override over the default", () => {
    const defaults = { lights_on: "{count} on" };
    expect(localize(defaults, undefined, "lights_on", { count: 1 })).toBe("1 on");
    expect(localize(defaults, { lights_on: "{count} upaljeno" }, "lights_on", { count: 1 })).toBe("1 upaljeno");
  });
});
