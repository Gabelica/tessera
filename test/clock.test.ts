import { fakeHass } from "./helpers/hass";
import { mount, root, settle } from "./helpers/render";
import { TesseraClockCard, formatClock, formatClockDate } from "../src/cards/clock-card";

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const $ = (el: Element, sel: string) => root(el).querySelector(sel) as HTMLElement | null;

describe("clock card", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date(2026, 11, 14, 21, 5, 15)); // Monday 14 December, 21:05:15
  });

  it("shows time, date and the seconds ring", async () => {
    const el = await mount("tessera-clock-card", { time_format: "24" }, fakeHass());
    expect($(el, ".time")?.textContent).toBe("21:05");
    expect($(el, ".date")?.textContent).toBe("12/14");
    const ring = $(el, ".ring")!;
    expect(parseFloat(ring.style.strokeDashoffset)).toBeCloseTo(2 * Math.PI * 140 * 0.75, 1);
    expect($(el, ".day")).toBeNull();
  });

  it("shows the weekday above, below or before the date", async () => {
    const above = await mount("tessera-clock-card", { show_day: true }, fakeHass());
    expect($(above, ".face")?.firstElementChild?.className).toBe("day");
    expect($(above, ".day")?.textContent).toBe("Monday");
    const inline = await mount("tessera-clock-card", { show_day: true, day_position: "inline", day_format: "short" }, fakeHass());
    expect($(inline, ".date")?.textContent).toBe("Mon, 12/14");
    expect($(inline, ".day")).toBeNull();
    const below = await mount("tessera-clock-card", { show_day: true, day_position: "below" }, fakeHass());
    expect($(below, ".face")?.lastElementChild?.className).toBe("day");
  });

  it("uses the 12-hour clock from the setting or the user profile", async () => {
    const el = await mount("tessera-clock-card", { time_format: "12" }, fakeHass());
    expect($(el, ".time")?.textContent).toBe("09:05PM");
    const hass = { ...fakeHass(), locale: { language: "en", time_format: "12" } };
    const auto = await mount("tessera-clock-card", {}, hass);
    expect($(auto, ".meridiem")?.textContent).toBe("PM");
  });

  it("ticks every second", async () => {
    const el = await mount("tessera-clock-card", { time_format: "24" }, fakeHass());
    vi.advanceTimersByTime(45_100);
    await settle(el);
    expect($(el, ".time")?.textContent).toBe("21:06");
  });

  it("keeps the old clock-card options working", async () => {
    const el = await mount(
      "tessera-clock-card",
      { size: 400, show_background: true, background_color: "black", background_shape: "circle", number_color: "red", date_format: "dd_mm" },
      fakeHass(),
    );
    expect(el.style.getPropertyValue("--tsr-clock-size")).toBe("400px");
    expect(el.getAttribute("shape")).toBe("circle");
    expect(el.style.getPropertyValue("--tsr-time-color")).toBe("var(--red-color)");
    expect(el.style.getPropertyValue("--tsr-card-background-color")).toBe("var(--black-color)");
    expect($(el, ".date")?.textContent).toBe("14/12");
  });

  it("formats time and date", () => {
    const d = new Date(2026, 0, 3, 0, 7);
    expect(formatClock(d, false)).toEqual({ time: "00:07", meridiem: undefined });
    expect(formatClock(d, true)).toEqual({ time: "12:07", meridiem: "AM" });
    expect(formatClockDate(d, "mm_dd")).toBe("01/03");
  });

  it("offers every option in the visual editor", () => {
    const schema = JSON.stringify(TesseraClockCard.getConfigForm().schema);
    for (const key of ["show_date", "date_format", "time_format", "size", "show_background", "background_color", "number_color", "background_shape", "show_ring", "show_day", "day_format", "day_position", "tap_action", "style", "styles"]) {
      expect(schema).toContain(`"${key}"`);
    }
  });
});
