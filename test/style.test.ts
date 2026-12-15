import { hostStyleVars, partStyles, partVar, styleValue } from "../src/shared/style";

describe("style values", () => {
  it("turns numbers into px, opacity into %, blur into a filter", () => {
    expect(styleValue("border_radius", 14)).toBe("14px");
    expect(styleValue("background_opacity", 40)).toBe("40%");
    expect(styleValue("background_opacity", 140)).toBe("100%");
    expect(styleValue("blur", 12)).toBe("blur(12px)");
    expect(styleValue("blur", 0)).toBe("none");
  });

  it("maps HA colour names to their variables and passes other colours through", () => {
    expect(styleValue("color", "red")).toBe("var(--red-color)");
    expect(styleValue("color", "#ff0000")).toBe("#ff0000");
  });

  it("skips empty values", () => {
    expect(styleValue("color", "")).toBeUndefined();
    expect(styleValue("blur", undefined)).toBeUndefined();
  });
});

describe("host style variables", () => {
  it("writes one --tsr variable per part and property", () => {
    expect(hostStyleVars({ tile_active: { background_opacity: 25, border_radius: 14 } })).toEqual({
      "--tsr-tile-active-background-opacity": "25%",
      "--tsr-tile-active-border-radius": "14px",
    });
  });
});

describe("part resolution order", () => {
  it("reads card config, then the card's theme variable, then the fallback", () => {
    expect(partVar("button", "icon", "color", "var(--primary-color)")).toBe(
      "var(--tsr-icon-color, var(--tessera-button-icon-color, var(--primary-color)))",
    );
  });

  it("only emits rules for properties the part has a fallback for", () => {
    const css = partStyles("button", [
      { name: "card", selector: "ha-card", label: "Card", fallback: { background_color: "var(--ha-card-background)" } },
    ]).cssText;
    expect(css).toContain("ha-card {");
    expect(css).toContain("color-mix(in srgb, var(--tsr-card-background-color");
    expect(css).not.toContain("border-radius");
  });
});
