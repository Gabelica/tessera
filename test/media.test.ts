import { entity, fakeHass } from "./helpers/hass";
import { mount, root, settle } from "./helpers/render";
import { TesseraMediaCard, formatPlayTime, mediaPosition } from "../src/cards/media-card";

afterEach(() => (document.body.innerHTML = ""));

const ALL = 1 | 2 | 4 | 8 | 16 | 32 | 128 | 256 | 1024 | 2048 | 16384 | 32768 | 65536 | 262144 | 524288;
const player = (state = "playing", extra: Record<string, unknown> = {}) =>
  entity("media_player.speaker", state, {
    friendly_name: "Speaker",
    supported_features: ALL,
    media_title: "Song",
    media_artist: "Artist",
    media_album_name: "Album",
    source: "Kitchen",
    source_list: ["Kitchen", "Office"],
    volume_level: 0.4,
    media_duration: 200,
    media_position: 50,
    media_position_updated_at: new Date().toISOString(),
    shuffle: false,
    repeat: "off",
    entity_picture: "/api/media_player_proxy/x",
    ...extra,
  });
const $ = (el: Element, sel: string) => root(el).querySelector(sel) as HTMLElement;
const $$ = (el: Element, sel: string) => [...root(el).querySelectorAll(sel)] as HTMLElement[];

describe("media card", () => {
  it("draws the big player: header, artwork, texts, progress with times, controls, volume", async () => {
    const hass = fakeHass([player()]);
    const el = await mount("tessera-media-card", { entity: "media_player.speaker" }, hass);
    expect($(el, ".header .name").textContent).toBe("Speaker");
    expect($(el, ".art img").getAttribute("src")).toBe("/api/media_player_proxy/x");
    expect($(el, ".title").textContent).toBe("Song");
    expect($(el, ".artist").textContent).toBe("Artist · Album");
    expect($(el, ".source").textContent).toBe("Kitchen");
    expect(parseFloat($(el, ".bar").style.width)).toBeCloseTo(25, 0);
    expect($$(el, ".times span").map((s) => s.textContent)).toEqual(["0:50", "3:20"]);
    expect($$(el, ".transport .ctl").map((b) => b.getAttribute("aria-label"))).toEqual(["Shuffle", "Previous", "Pause", "Next", "Repeat"]);
    expect(($(el, ".volume") as HTMLInputElement).value).toBe("40");
  });

  it("runs the controls", async () => {
    const hass = fakeHass([player()]);
    const el = await mount("tessera-media-card", { entity: "media_player.speaker" }, hass);
    for (const b of $$(el, ".transport .ctl")) b.click();
    expect(hass.calls.map((c) => [c.service, c.data])).toEqual([
      ["shuffle_set", { entity_id: "media_player.speaker", shuffle: true }],
      ["media_previous_track", { entity_id: "media_player.speaker" }],
      ["media_play_pause", { entity_id: "media_player.speaker" }],
      ["media_next_track", { entity_id: "media_player.speaker" }],
      ["repeat_set", { entity_id: "media_player.speaker", repeat: "all" }],
    ]);
  });

  it("sets the volume and the source", async () => {
    const hass = fakeHass([player()]);
    const el = await mount("tessera-media-card", { entity: "media_player.speaker", controls: ["volume", "source"] }, hass);
    const range = $(el, ".volume") as HTMLInputElement;
    range.value = "70";
    range.dispatchEvent(new Event("change"));
    const select = $(el, "select") as HTMLSelectElement;
    expect(select.value).toBe("Kitchen");
    select.value = "Office";
    select.dispatchEvent(new Event("change"));
    expect(hass.calls.map((c) => [c.service, c.data])).toEqual([
      ["volume_set", { entity_id: "media_player.speaker", volume_level: 0.7 }],
      ["select_source", { entity_id: "media_player.speaker", source: "Office" }],
    ]);
  });

  it("leaves out controls the player cannot do", async () => {
    const hass = fakeHass([player("playing", { supported_features: 1 | 16384 })]);
    const el = await mount("tessera-media-card", { entity: "media_player.speaker" }, hass);
    expect($$(el, ".ctl").map((b) => b.getAttribute("aria-label"))).toEqual(["Pause"]);
    expect($(el, ".volume")).toBeNull();
    expect($(el, ".seek").classList.contains("seekable")).toBe(false);
  });

  it("draws the small preset in one row with a thin progress line", async () => {
    const hass = fakeHass([player()]);
    const el = await mount("tessera-media-card", { entity: "media_player.speaker", preset: "small" }, hass);
    expect(el.getAttribute("preset")).toBe("small");
    expect($(el, ".header")).toBeNull();
    expect($$(el, ".ctl").map((b) => b.getAttribute("aria-label"))).toEqual(["Pause", "Next"]);
    expect($(el, ".times")).toBeNull();
    expect($(el, ".progress")).not.toBeNull();
  });

  it("hides itself when off with hide_when_off, and tells HA", async () => {
    const hass = fakeHass([player("off")]);
    const events: boolean[] = [];
    document.addEventListener("card-visibility-changed", (e) => events.push((e as CustomEvent).detail.value), { capture: true });
    const el = await mount("tessera-media-card", { entity: "media_player.speaker", hide_when_off: true }, hass);
    expect(el.hidden).toBe(true);
    (el as any).hass = { ...hass, states: { "media_player.speaker": player() } };
    await settle(el);
    expect(el.hidden).toBe(false);
    expect(events).toEqual([false, true]);
  });

  it("joins and unjoins speakers", async () => {
    const hass = fakeHass([player("playing", { group_members: ["media_player.speaker", "media_player.office"] }), entity("media_player.office", "playing"), entity("media_player.kitchen", "idle")]);
    const el = await mount("tessera-media-card", { entity: "media_player.speaker", group_entities: ["media_player.office", "media_player.kitchen"] }, hass);
    const [office, kitchen] = $$(el, ".speaker");
    expect(office.classList.contains("on")).toBe(true);
    office.click();
    kitchen.click();
    expect(hass.calls.map((c) => [c.service, c.data])).toEqual([
      ["unjoin", { entity_id: "media_player.office" }],
      ["join", { entity_id: "media_player.speaker", group_members: ["media_player.kitchen"] }],
    ]);
  });

  it("formats play times and counts the position on while playing", () => {
    expect(formatPlayTime(65)).toBe("1:05");
    expect(formatPlayTime(3725)).toBe("1:02:05");
    const p = player("playing", { media_position: 10, media_position_updated_at: new Date(1000).toISOString() });
    expect(mediaPosition(p, 6000)).toBe(15);
  });

  it("offers every option in the visual editor", () => {
    const schema = JSON.stringify(TesseraMediaCard.getConfigForm().schema);
    for (const key of ["preset", "controls", "show_header", "show_artwork", "artwork_as_background", "show_progress", "show_times", "seekable", "show_source", "hide_when_off", "group_entities", "style", "styles", "strings"]) {
      expect(schema).toContain(`"${key}"`);
    }
  });
});
