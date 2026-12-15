import { entity, fakeHass } from "./helpers/hass";
import { mount, root } from "./helpers/render";
import { TesseraChipsCard } from "../src/cards/chips-card";
import { TesseraBadge } from "../src/cards/badge";

const chipsOf = (card: Element) => [...root(card).querySelectorAll("tessera-chip")];
const inner = (chip: Element) => root(chip).querySelector(".chip") as HTMLElement;

afterEach(() => (document.body.innerHTML = ""));

describe("chips card", () => {
  it("renders an entity chip with its state and the HA state colour", async () => {
    const hass = fakeHass([entity("sensor.battery", "80 %")]);
    const card = await mount("tessera-chips-card", { chips: [{ entity: "sensor.battery" }] }, hass);
    const [chip] = chipsOf(card);
    expect(root(chip).querySelector(".text")?.textContent).toBe("80 %");
    expect((chip as HTMLElement).style.getPropertyValue("--tsr-entity-color")).toContain("--state-sensor-");
    expect(inner(chip).classList.contains("pill")).toBe(true);
  });

  it("draws a button chip as a square with a count dot that hides at 0", async () => {
    const hass = fakeHass([entity("todo.alerts", "3")]);
    const card = await mount("tessera-chips-card", { chips: [{ type: "button", icon: "mdi:bell", count: "todo.alerts" }] }, hass);
    const [chip] = chipsOf(card);
    expect(inner(chip).classList.contains("square")).toBe(true);
    expect(root(chip).querySelector(".count")?.textContent).toBe("3");

    const hass2 = fakeHass([entity("todo.alerts", "0")]);
    (card as any).hass = hass2;
    await (card as any).updateComplete;
    await (chip as any).updateComplete;
    expect(root(chip).querySelector(".count")).toBeNull();
  });

  it("takes the colour of the first matching colour condition and marks the chip active", async () => {
    const hass = fakeHass([entity("sensor.glucose", "12.4")]);
    const card = await mount(
      "tessera-chips-card",
      {
        chips: [
          {
            entity: "sensor.glucose",
            color_conditions: [
              { color: "red", conditions: [{ condition: "numeric_state", entity: "sensor.glucose", above: 10 }] },
              { color: "blue", conditions: [{ condition: "numeric_state", entity: "sensor.glucose", below: 3.9 }] },
            ],
          },
        ],
      },
      hass,
    );
    const [chip] = chipsOf(card);
    expect((chip as HTMLElement).style.getPropertyValue("--tsr-entity-color")).toBe("var(--red-color)");
    expect(inner(chip).classList.contains("active")).toBe(true);
  });

  it("hides chips whose visibility conditions fail", async () => {
    const hass = fakeHass([entity("binary_sensor.door", "off")]);
    const card = await mount(
      "tessera-chips-card",
      { chips: [{ entity: "binary_sensor.door", visibility: [{ condition: "state", entity: "binary_sensor.door", state: "on" }] }, { type: "button", icon: "mdi:wifi" }] },
      hass,
    );
    expect(chipsOf(card)).toHaveLength(1);
  });

  it("sends the chip's tap action to HA", async () => {
    const hass = fakeHass([entity("light.desk", "on")]);
    const card = await mount("tessera-chips-card", { chips: [{ entity: "light.desk", tap_action: { action: "toggle" } }] }, hass);
    const events: any[] = [];
    card.addEventListener("hass-action", (e) => events.push((e as CustomEvent).detail));
    const el = inner(chipsOf(card)[0]);
    el.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));
    el.dispatchEvent(new PointerEvent("pointerup", { button: 0, bubbles: true }));
    expect(events).toEqual([{ config: { entity: "light.desk", tap_action: { action: "toggle" }, hold_action: undefined, double_tap_action: undefined }, action: "tap" }]);
  });

  it("applies the card's style: as host variables", async () => {
    const card = await mount("tessera-chips-card", { chips: [], style: { chip: { border_radius: 8 } } }, fakeHass());
    expect((card as HTMLElement).style.getPropertyValue("--tsr-chip-border-radius")).toBe("8px");
  });

  it("offers every option in the visual editor", () => {
    const names = JSON.stringify(TesseraChipsCard.getConfigForm().schema);
    for (const key of ["chips", "align", "styles", "style", "color_conditions", "count", "shape", "visibility"]) expect(names).toContain(`"${key}"`);
  });
});

describe("badge", () => {
  it("renders one chip, with chip_type picking the type", async () => {
    const badge = await mount("tessera-badge", { chip_type: "template", content: "Tuesday" }, fakeHass());
    const chip = root(badge).querySelector("tessera-chip")!;
    expect(root(chip).querySelector(".text")?.textContent).toBe("Tuesday");
    expect(JSON.stringify(TesseraBadge.getConfigForm().schema)).toContain('"chip_type"');
  });
});

describe("chips card grid size", () => {
  it("grows with its content, so wrapped chips never overlap the next card", () => {
    expect(new TesseraChipsCard().getGridOptions().rows).toBe("auto");
  });
});
