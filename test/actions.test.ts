import { DOUBLE_TAP_MS, GestureHandler, HOLD_MS, runAction } from "../src/shared/actions";
import { fakeHass } from "./helpers/hass";

function pointer(type: string, x = 0, y = 0) {
  return new PointerEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true });
}

describe("gestures", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("taps at once when there is no double tap action", () => {
    const el = document.createElement("div");
    const seen: string[] = [];
    new GestureHandler(el, (k) => seen.push(k), () => false);
    el.dispatchEvent(pointer("pointerdown"));
    el.dispatchEvent(pointer("pointerup"));
    expect(seen).toEqual(["tap"]);
  });

  it("reports hold after the hold time and no tap on release", () => {
    const el = document.createElement("div");
    const seen: string[] = [];
    new GestureHandler(el, (k) => seen.push(k), () => false);
    el.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(HOLD_MS + 1);
    el.dispatchEvent(pointer("pointerup"));
    expect(seen).toEqual(["hold"]);
  });

  it("waits for a second tap only when a double tap action exists", () => {
    const el = document.createElement("div");
    const seen: string[] = [];
    new GestureHandler(el, (k) => seen.push(k), () => true);
    el.dispatchEvent(pointer("pointerdown"));
    el.dispatchEvent(pointer("pointerup"));
    expect(seen).toEqual([]);
    el.dispatchEvent(pointer("pointerdown"));
    el.dispatchEvent(pointer("pointerup"));
    expect(seen).toEqual(["double_tap"]);
    el.dispatchEvent(pointer("pointerdown"));
    el.dispatchEvent(pointer("pointerup"));
    vi.advanceTimersByTime(DOUBLE_TAP_MS + 1);
    expect(seen).toEqual(["double_tap", "tap"]);
  });

  it("cancels when the pointer moves away (a scroll, a drag)", () => {
    const el = document.createElement("div");
    const seen: string[] = [];
    new GestureHandler(el, (k) => seen.push(k), () => false);
    el.dispatchEvent(pointer("pointerdown", 0, 0));
    el.dispatchEvent(pointer("pointermove", 0, 40));
    el.dispatchEvent(pointer("pointerup", 0, 40));
    vi.advanceTimersByTime(HOLD_MS + 1);
    expect(seen).toEqual([]);
  });

  it("keeps an isolated icon's events from reaching the card", () => {
    const card = document.createElement("div");
    const icon = document.createElement("span");
    card.append(icon);
    const seen: string[] = [];
    new GestureHandler(card, (k) => seen.push(`card:${k}`), () => false);
    new GestureHandler(icon, (k) => seen.push(`icon:${k}`), () => false, true);
    icon.dispatchEvent(pointer("pointerdown"));
    icon.dispatchEvent(pointer("pointerup"));
    expect(seen).toEqual(["icon:tap"]);
  });
});

describe("running actions", () => {
  it("hands the action to HA with hass-action", async () => {
    const el = document.createElement("div");
    const events: any[] = [];
    el.addEventListener("hass-action", (e) => events.push((e as CustomEvent).detail));
    await runAction(el, fakeHass(), { entity: "light.a", tap_action: { action: "toggle" } }, "tap");
    expect(events).toEqual([{ config: { entity: "light.a", tap_action: { action: "toggle" } }, action: "tap" }]);
  });

  it("does nothing for none", async () => {
    const el = document.createElement("div");
    const events: any[] = [];
    el.addEventListener("hass-action", (e) => events.push(e));
    await runAction(el, fakeHass(), { tap_action: { action: "none" } }, "tap");
    expect(events).toEqual([]);
  });

  it("calls a perform-action with a message itself and shows the message after", async () => {
    const el = document.createElement("div");
    const notes: string[] = [];
    el.addEventListener("hass-notification", (e) => notes.push((e as CustomEvent).detail.message));
    const hass = fakeHass();
    await runAction(
      el,
      hass,
      { tap_action: { action: "perform-action", perform_action: "input_button.press", target: { entity_id: "input_button.x" }, message: "Done" } },
      "tap",
    );
    expect(hass.calls).toEqual([{ domain: "input_button", service: "press", data: {}, target: { entity_id: "input_button.x" } }]);
    expect(notes).toEqual(["Done"]);
  });

  it("skips the message when HA asks for confirmation", async () => {
    const el = document.createElement("div");
    const notes: string[] = [];
    el.addEventListener("hass-notification", (e) => notes.push((e as CustomEvent).detail.message));
    await runAction(el, fakeHass(), { tap_action: { action: "toggle", confirmation: true, message: "Done" } }, "tap");
    expect(notes).toEqual([]);
  });
});
