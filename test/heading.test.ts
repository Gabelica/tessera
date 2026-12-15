import { entity, fakeHass } from "./helpers/hass";
import { mount, root } from "./helpers/render";

afterEach(() => (document.body.innerHTML = ""));

describe("heading card", () => {
  it("shows title, subtitle, meta and button chips", async () => {
    const hass = fakeHass([entity("climate.living_room", "heat")]);
    const card = await mount(
      "tessera-heading-card",
      { title: "Climate", subtitle: "Living room", meta: "21 °C", icon: "mdi:thermostat", buttons: [{ type: "button", entity: "climate.living_room", icon: "mdi:power", tap_action: { action: "toggle" } }] },
      hass,
    );
    const r = root(card);
    expect(r.querySelector(".title")?.textContent).toBe("Climate");
    expect(r.querySelector(".subtitle")?.textContent).toBe("Living room");
    expect(r.querySelector(".meta")?.textContent).toBe("21 °C");
    expect(r.querySelectorAll("tessera-chip")).toHaveLength(1);
    expect(r.querySelector(".line")).toBeNull();
  });

  it("draws the separator line where asked", async () => {
    const after = await mount("tessera-heading-card", { title: "Lights", line: "after", line_thickness: 2, line_color: "amber" }, fakeHass());
    expect(root(after).querySelectorAll(".line")).toHaveLength(1);
    expect((after as HTMLElement).style.getPropertyValue("--tsr-line-color")).toBe("var(--amber-color)");
    expect((after as HTMLElement).style.getPropertyValue("--tsr-line-thickness")).toBe("2px");
    const both = await mount("tessera-heading-card", { title: "Lights", line: "both" }, fakeHass());
    expect(root(both).querySelectorAll(".line")).toHaveLength(2);
  });

  it("accepts the separator's name as the title", async () => {
    const card = await mount("tessera-heading-card", { name: "Kitchen" }, fakeHass());
    expect(root(card).querySelector(".title")?.textContent).toBe("Kitchen");
  });
});
