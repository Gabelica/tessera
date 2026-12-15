// The media card `tessera-media-card`: any media player, as the big Dom player or a one-row small player.
import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { state } from "lit/decorators.js";
import { fireEvent } from "../shared/actions";
import { TesseraElement } from "../shared/base";
import { isUnavailable } from "../shared/colors";
import { actionsSchema, configForm, styleSchema, type ConfigForm, type Schema } from "../shared/editor";
import { entityName, formatState } from "../shared/entity";
import { gestures } from "../shared/gestures";
import { partStyles, type PartDefinition } from "../shared/style";
import type { BaseCardConfig, HassEntity } from "../shared/types";

/** A control the card can show; `controls` lists them in order. */
export type MediaControl =
  | "shuffle"
  | "previous"
  | "play_pause"
  | "next"
  | "repeat"
  | "power"
  | "volume"
  | "volume_buttons"
  | "mute"
  | "source"
  | "sound_mode";

/** Config of `tessera-media-card`. */
export interface MediaCardConfig extends BaseCardConfig {
  preset?: "big" | "small";
  show_header?: boolean;
  controls?: MediaControl[];
  show_artwork?: boolean;
  artwork_as_background?: boolean;
  show_progress?: boolean;
  show_times?: boolean;
  seekable?: boolean;
  show_source?: boolean;
  hide_when_off?: boolean;
  group_entities?: string[];
}

/** Defaults each preset fills in; the user's own options win. */
const PRESETS: Record<"big" | "small", Partial<MediaCardConfig>> = {
  big: {
    show_header: true,
    controls: ["shuffle", "previous", "play_pause", "next", "repeat", "volume"],
    show_artwork: true,
    show_progress: true,
    show_times: true,
    show_source: true,
  },
  small: {
    show_header: false,
    controls: ["play_pause", "next"],
    show_artwork: true,
    show_progress: true,
    show_times: false,
    show_source: false,
  },
};

/** HA's media player feature bits. */
const F = {
  PAUSE: 1,
  SEEK: 2,
  VOLUME_SET: 4,
  VOLUME_MUTE: 8,
  PREVIOUS: 16,
  NEXT: 32,
  TURN_ON: 128,
  TURN_OFF: 256,
  VOLUME_STEP: 1024,
  SELECT_SOURCE: 2048,
  PLAY: 16384,
  SHUFFLE: 32768,
  SOUND_MODE: 65536,
  REPEAT: 262144,
  GROUPING: 524288,
} as const;

/** Controls drawn in the transport row; the rest get rows of their own. */
const TRANSPORT: MediaControl[] = ["shuffle", "previous", "play_pause", "next", "repeat", "power"];
const OFF_STATES = ["off", "idle", "standby", "unavailable", "unknown"];

const STRINGS = {
  shuffle: "Shuffle",
  previous: "Previous",
  play: "Play",
  pause: "Pause",
  next: "Next",
  repeat: "Repeat",
  power: "Turn on or off",
  volume: "Volume",
  volume_down: "Volume down",
  volume_up: "Volume up",
  mute: "Mute",
  source: "Source",
  sound_mode: "Sound mode",
  seek: "Position",
  group: "Speakers",
};

/** Style parts of the media card. */
export const MEDIA_PARTS: readonly PartDefinition[] = [
  {
    name: "card",
    selector: "ha-card",
    label: "Card",
    fallback: {
      background_color: "var(--ha-card-background, var(--card-background-color))",
      blur: "var(--ha-card-backdrop-filter, none)",
      border_radius: "var(--ha-card-border-radius, 12px)",
      border_width: "var(--ha-card-border-width, 1px)",
      border_color: "var(--ha-card-border-color, var(--divider-color))",
      box_shadow: "var(--ha-card-box-shadow, none)",
    },
  },
  { name: "icon", selector: ".header .icon", label: "Header icon", fallback: { color: "var(--primary-color)", icon_size: "22px" } },
  {
    name: "name",
    selector: ".header .name",
    label: "Header name",
    fallback: { color: "var(--primary-text-color)", font_size: "var(--ha-font-size-l, 18px)", font_weight: "800" },
  },
  { name: "meta", selector: ".header .meta", label: "Header state", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-m, 14px)" } },
  { name: "artwork", selector: ".art", label: "Artwork", fallback: { border_radius: "16px", box_shadow: "0 12px 30px rgba(0, 0, 0, 0.45)", background_color: "var(--ha-color-fill-neutral-normal-resting, var(--secondary-background-color))" } },
  { name: "title", selector: ".title", label: "Title", fallback: { color: "var(--primary-text-color)", font_size: "var(--ha-font-size-l, 18px)", font_weight: "800" } },
  { name: "artist", selector: ".artist", label: "Artist and album", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-m, 14px)" } },
  { name: "source", selector: ".source", label: "Source", fallback: { color: "var(--success-color)", font_size: "var(--ha-font-size-s, 13px)", icon_size: "16px" } },
  { name: "progress", selector: ".bar", label: "Progress bar", fallback: { background_color: "var(--primary-text-color)" } },
  {
    name: "progress_track",
    selector: ".track",
    label: "Progress track",
    fallback: { background_color: "var(--ha-color-fill-neutral-normal-resting, var(--secondary-background-color))", border_radius: "3px" },
  },
  { name: "times", selector: ".times", label: "Times", fallback: { color: "var(--secondary-text-color)", font_size: "var(--ha-font-size-s, 13px)" } },
  { name: "control", selector: ".ctl", label: "Control buttons", fallback: { color: "var(--secondary-text-color)", icon_size: "24px" } },
  { name: "control_active", selector: ".ctl.on", label: "Control when on", fallback: { color: "var(--primary-color)" } },
  {
    name: "play_button",
    selector: ".ctl.pp",
    label: "Play button",
    fallback: { background_color: "var(--primary-text-color)", color: "var(--card-background-color, #fff)", icon_size: "34px" },
  },
  { name: "volume", selector: ".volume", label: "Volume slider", fallback: { color: "var(--primary-text-color)" } },
  {
    name: "dropdown",
    selector: ".dropdown",
    label: "Dropdowns",
    fallback: {
      background_color: "var(--ha-color-fill-neutral-normal-resting, var(--secondary-background-color))",
      color: "var(--primary-text-color)",
      border_radius: "var(--ha-border-radius-pill, 999px)",
      font_size: "var(--ha-font-size-m, 14px)",
    },
  },
];

/** Seconds as m:ss, or h:mm:ss from an hour. */
export function formatPlayTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** The playing position now, counted on from `media_position_updated_at` while playing. */
export function mediaPosition(entity: HassEntity, now = Date.now()): number | undefined {
  const a = entity.attributes;
  if (typeof a.media_position !== "number") return undefined;
  let p = a.media_position;
  if (entity.state === "playing" && a.media_position_updated_at) p += (now - new Date(a.media_position_updated_at).getTime()) / 1000;
  return typeof a.media_duration === "number" ? Math.min(p, a.media_duration) : p;
}

/** Merges a preset's defaults under the user's config. */
function withPreset(config: MediaCardConfig): MediaCardConfig {
  return { ...(PRESETS[config.preset ?? "big"] ?? PRESETS.big), ...config };
}

/**
 * Any media player: header, artwork (or blurred behind the card), title, artist and source, a live progress bar
 * that seeks on tap, transport controls, volume, source and sound mode, and a speaker group row. Presets `big`
 * (the Dom player) and `small` (one row) only fill in defaults; every control can be listed in `controls`.
 */
export class TesseraMediaCard extends TesseraElement<MediaCardConfig> {
  protected static override readonly defaultStrings: Record<string, string> = STRINGS;

  /** HA keeps a hidden card connected so it can show itself again (see `card-visibility-changed`). */
  connectedWhileHidden = true;

  /** The volume (0 to 100) while dragging, until HA reports it. */
  @state() private pendingVolume?: number;
  private tick?: ReturnType<typeof setInterval>;
  private volumeTimer?: ReturnType<typeof setTimeout>;
  private volumeSentAt = 0;

  static override styles = [
    css`
      :host {
        display: block;
      }
      ha-card {
        position: relative;
        overflow: hidden;
        display: grid;
        gap: 14px;
        padding: 12px;
        box-sizing: border-box;
        height: 100%;
      }
      ha-card.unavailable .controls {
        opacity: 0.45;
        pointer-events: none;
      }
      .bg {
        position: absolute;
        inset: -40px;
        background-size: cover;
        background-position: center;
        filter: blur(30px) brightness(0.55) saturate(1.3);
        z-index: 0;
        pointer-events: none;
      }
      ha-card > :not(.bg) {
        position: relative;
        z-index: 1;
      }
      button {
        font: inherit;
        color: inherit;
        border: none;
        background: none;
        cursor: pointer;
        padding: 0;
        -webkit-tap-highlight-color: transparent;
      }
      button:focus-visible,
      select:focus-visible,
      input:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: 2px;
      }

      /* header */
      .header {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 40px;
        margin: 0 2px -4px;
      }
      .header .name {
        flex: 1 1 auto;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* now playing */
      .top {
        display: flex;
        gap: 14px;
        align-items: center;
        min-width: 0;
      }
      .art {
        width: 96px;
        flex: none;
        aspect-ratio: 1;
        overflow: hidden;
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 40px;
        color: var(--secondary-text-color);
      }
      .art img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .texts {
        min-width: 0;
        flex: 1 1 auto;
        display: grid;
        gap: 2px;
      }
      .title {
        line-height: 1.2;
        overflow: hidden;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
      }
      .artist {
        overflow: hidden;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
      }
      .source {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        margin-top: 4px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* progress */
      .track {
        height: 6px;
        overflow: hidden;
      }
      .seek {
        padding: 8px 0;
        margin: -8px 0;
      }
      .seek.seekable {
        cursor: pointer;
      }
      .bar {
        display: block;
        height: 100%;
        border-radius: inherit;
      }
      .times {
        display: flex;
        justify-content: space-between;
        margin-top: 6px;
        font-variant-numeric: tabular-nums;
      }

      /* controls */
      .transport {
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .ctl {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        flex: none;
      }
      .ctl.pp {
        width: 64px;
        height: 64px;
      }
      .ctl:disabled {
        opacity: 0.4;
        cursor: default;
      }
      .row {
        display: flex;
        align-items: center;
        gap: 10px;
        color: var(--secondary-text-color);
        --mdc-icon-size: 22px;
      }
      .row .ctl {
        width: 40px;
        height: 40px;
        --mdc-icon-size: 22px;
      }
      .percent {
        min-width: 48px;
        text-align: right;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }
      .volume {
        -webkit-appearance: none;
        appearance: none;
        flex: 1 1 auto;
        width: 100%;
        height: 28px;
        margin: 0;
        background: transparent;
        cursor: pointer;
      }
      .volume::-webkit-slider-runnable-track {
        height: 6px;
        border-radius: 3px;
        background: linear-gradient(90deg, currentColor var(--p, 50%), var(--ha-color-fill-neutral-normal-resting, rgba(127, 127, 127, 0.25)) var(--p, 50%));
      }
      .volume::-moz-range-track {
        height: 6px;
        border-radius: 3px;
        background: linear-gradient(90deg, currentColor var(--p, 50%), var(--ha-color-fill-neutral-normal-resting, rgba(127, 127, 127, 0.25)) var(--p, 50%));
      }
      .volume::-webkit-slider-thumb {
        -webkit-appearance: none;
        width: 22px;
        height: 22px;
        border-radius: 50%;
        background: #fff;
        margin-top: -8px;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
      }
      .volume::-moz-range-thumb {
        width: 22px;
        height: 22px;
        border: 0;
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
      }
      .selects {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .select {
        position: relative;
        display: inline-flex;
        min-width: 0;
        flex: 1 1 140px;
      }
      .dropdown {
        appearance: none;
        -webkit-appearance: none;
        font: inherit;
        border: none;
        width: 100%;
        padding: 8px 32px 8px 14px;
        min-height: 40px;
        cursor: pointer;
      }
      .dropdown option {
        color: initial;
      }
      .select .chevron {
        position: absolute;
        right: 10px;
        top: 50%;
        transform: translateY(-50%);
        pointer-events: none;
        --mdc-icon-size: 18px;
      }
      .group {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .speaker {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: var(--ha-border-radius-pill, 999px);
        background: var(--ha-color-fill-neutral-quiet-resting, var(--secondary-background-color));
        color: var(--secondary-text-color);
        --mdc-icon-size: 18px;
      }
      .speaker.on {
        background: color-mix(in srgb, var(--primary-color) 22%, transparent);
        color: var(--primary-text-color);
      }

      /* small: one row */
      :host([preset="small"]) ha-card {
        grid-template-columns: auto minmax(0, 1fr) auto;
        align-items: center;
        gap: 10px;
        padding: 8px;
      }
      :host([preset="small"]) .top {
        display: contents;
      }
      :host([preset="small"]) .art {
        width: 48px;
        border-radius: 12px;
        box-shadow: none;
        --mdc-icon-size: 24px;
      }
      :host([preset="small"]) .title {
        font-size: var(--ha-font-size-m, 15px);
        -webkit-line-clamp: 1;
      }
      :host([preset="small"]) .artist {
        font-size: var(--ha-font-size-s, 13px);
        -webkit-line-clamp: 1;
      }
      :host([preset="small"]) .transport {
        gap: 2px;
      }
      :host([preset="small"]) .ctl {
        width: 40px;
        height: 40px;
        --mdc-icon-size: 22px;
      }
      :host([preset="small"]) .ctl.pp {
        width: 44px;
        height: 44px;
        --mdc-icon-size: 26px;
      }
      :host([preset="small"]) .header,
      :host([preset="small"]) .row,
      :host([preset="small"]) .selects,
      :host([preset="small"]) .group,
      :host([preset="small"]) .progress.with-times {
        grid-column: 1 / -1;
      }
      :host([preset="small"]) .progress:not(.with-times) {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
      }
      :host([preset="small"]) .progress:not(.with-times) .seek {
        padding: 0;
        margin: 0;
      }
      :host([preset="small"]) .progress:not(.with-times) .track {
        height: 3px;
        border-radius: 0;
      }
    `,
    partStyles("media-card", MEDIA_PARTS),
  ];

  static getConfigForm(): ConfigForm {
    const controls: [MediaControl, string][] = [
      ["shuffle", "Shuffle"],
      ["previous", "Previous"],
      ["play_pause", "Play and pause"],
      ["next", "Next"],
      ["repeat", "Repeat"],
      ["power", "Power"],
      ["volume", "Volume slider"],
      ["volume_buttons", "Volume − and +"],
      ["mute", "Mute"],
      ["source", "Source"],
      ["sound_mode", "Sound mode"],
    ];
    const display: Schema = {
      type: "grid",
      name: "",
      column_min_width: "140px",
      schema: [
        { name: "show_header", selector: { boolean: {} } },
        { name: "show_artwork", selector: { boolean: {} } },
        { name: "artwork_as_background", selector: { boolean: {} } },
        { name: "show_progress", selector: { boolean: {} } },
        { name: "show_times", selector: { boolean: {} } },
        { name: "seekable", label: "Tap to seek", selector: { boolean: {} } },
        { name: "show_source", selector: { boolean: {} } },
        { name: "hide_when_off", selector: { boolean: {} } },
      ],
    };
    return configForm([
      { name: "entity", required: true, selector: { entity: { domain: ["media_player"] } } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { template: {} } },
          { name: "icon", selector: { icon: {} }, context: { icon_entity: "entity" } },
          { name: "preset", selector: { select: { mode: "dropdown", options: [{ value: "big", label: "Big" }, { value: "small", label: "Small" }] } } },
        ],
      },
      {
        name: "controls",
        selector: { select: { multiple: true, reorder: true, mode: "list", options: controls.map(([value, label]) => ({ value, label })) } },
      },
      display,
      { name: "group_entities", label: "Speakers to group", selector: { entity: { domain: ["media_player"], multiple: true } } },
      actionsSchema({ icon: false }),
      styleSchema(MEDIA_PARTS),
      {
        type: "expandable",
        name: "strings",
        title: "Texts",
        icon: "mdi:translate",
        schema: Object.entries(STRINGS).map(([key, label]) => ({ name: key, label, selector: { text: {} } })),
      },
    ]);
  }

  static getStubConfig(_hass: unknown, entities: string[] = []): Partial<MediaCardConfig> {
    const entity = entities.find((e) => e.startsWith("media_player."));
    return entity ? { entity } : {};
  }

  protected override normalizeConfig(config: MediaCardConfig): MediaCardConfig {
    return withPreset(config);
  }

  protected override watchedEntities(): string[] {
    const c = this.config!;
    return [...(c.entity ? [c.entity] : []), ...(c.group_entities ?? [])];
  }

  getCardSize(): number {
    return this.config?.preset === "small" ? 1 : 5;
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  protected override cardActions() {
    const c = this.config!;
    return {
      entity: c.entity,
      tap_action: c.tap_action ?? (c.entity ? { action: "more-info" as const } : undefined),
      hold_action: c.hold_action ?? (c.entity ? { action: "more-info" as const } : undefined),
      double_tap_action: c.double_tap_action,
    };
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.tick);
    this.tick = undefined;
    clearTimeout(this.volumeTimer);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const c = this.config!;
    const entity = this.stateObj();
    const hidden = !!c.hide_when_off && (!entity || OFF_STATES.includes(entity.state));
    if (hidden !== this.hidden) {
      this.hidden = hidden;
      fireEvent(this, "card-visibility-changed", { value: !hidden });
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const c = this.config!;
    this.setAttribute("preset", c.preset ?? "big");
    for (const select of this.renderRoot.querySelectorAll<HTMLSelectElement>("select[data-value]")) {
      if (select.value !== select.dataset.value) select.value = select.dataset.value ?? "";
    }
    const entity = this.stateObj();
    // The position moves every second while playing.
    const ticking = !!c.show_progress && entity?.state === "playing" && typeof entity.attributes.media_duration === "number";
    if (ticking && !this.tick) this.tick = setInterval(() => this.requestUpdate(), 1000);
    if (!ticking && this.tick) {
      clearInterval(this.tick);
      this.tick = undefined;
    }
    if (changed.has("hass") && this.pendingVolume !== undefined && entity && !this.volumeTimer) {
      if (Math.abs((entity.attributes.volume_level ?? 0) * 100 - this.pendingVolume) <= 1) this.pendingVolume = undefined;
    }
  }

  // ---- actions ----

  /** Calls a `media_player` action on the card's entity, with haptic feedback. */
  private call(service: string, data: Record<string, unknown> = {}): void {
    const c = this.config!;
    if (!this.hass || !c.entity) return;
    if (c.haptics !== false) fireEvent(window, "haptic", "light");
    void this.hass.callService("media_player", service, { entity_id: c.entity, ...data });
  }

  /** Seeks to where the progress bar was tapped. */
  private seek(e: MouseEvent, duration: number): void {
    const track = e.currentTarget as HTMLElement;
    const rect = track.getBoundingClientRect();
    if (!rect.width) return;
    const fraction = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    this.call("media_seek", { seek_position: Math.round(fraction * duration) });
  }

  /** Volume slider input: shows the value at once and sends it at most every 200 ms, and once more at the end. */
  private onVolume(e: Event, final: boolean): void {
    const value = Number((e.target as HTMLInputElement).value);
    this.pendingVolume = value;
    const send = () => {
      this.volumeSentAt = Date.now();
      this.call("volume_set", { volume_level: value / 100 });
    };
    clearTimeout(this.volumeTimer);
    this.volumeTimer = undefined;
    if (final || Date.now() - this.volumeSentAt >= 200) send();
    else
      this.volumeTimer = setTimeout(() => {
        this.volumeTimer = undefined;
        send();
      }, 200);
  }

  /** Adds a speaker to the player's group, or takes it out. */
  private toggleGroupMember(id: string, joined: boolean): void {
    const c = this.config!;
    if (!this.hass || !c.entity) return;
    if (c.haptics !== false) fireEvent(window, "haptic", "light");
    if (joined) void this.hass.callService("media_player", "unjoin", { entity_id: id });
    else void this.hass.callService("media_player", "join", { entity_id: c.entity, group_members: [id] });
  }

  // ---- rendering ----

  /** One transport button, or nothing when the player cannot do it. */
  private renderTransport(control: MediaControl, entity: HassEntity, features: number): TemplateResult | typeof nothing {
    const a = entity.attributes;
    const playing = entity.state === "playing";
    const off = entity.state === "off";
    const button = (icon: string, label: string, onClick: () => void, extra: { cls?: string; pressed?: boolean } = {}) =>
      html`<button class="ctl ${extra.cls ?? ""} ${extra.pressed ? "on" : ""}" aria-label=${label} aria-pressed=${extra.pressed === undefined ? nothing : String(extra.pressed)} @click=${onClick}>
        <ha-icon .icon=${icon}></ha-icon>
      </button>`;
    switch (control) {
      case "shuffle":
        return features & F.SHUFFLE && !off ? button("mdi:shuffle-variant", this.t("shuffle"), () => this.call("shuffle_set", { shuffle: !a.shuffle }), { pressed: !!a.shuffle }) : nothing;
      case "previous":
        return features & F.PREVIOUS && !off ? button("mdi:skip-previous", this.t("previous"), () => this.call("media_previous_track")) : nothing;
      case "next":
        return features & F.NEXT && !off ? button("mdi:skip-next", this.t("next"), () => this.call("media_next_track")) : nothing;
      case "play_pause":
        if (off || !(features & (F.PAUSE | F.PLAY))) return nothing;
        return button(playing ? "mdi:pause" : "mdi:play", this.t(playing ? "pause" : "play"), () => this.call("media_play_pause"), { cls: "pp" });
      case "repeat": {
        if (!(features & F.REPEAT) || off) return nothing;
        const repeat = a.repeat ?? "off";
        const next = repeat === "off" ? "all" : repeat === "all" ? "one" : "off";
        return button(repeat === "one" ? "mdi:repeat-once" : repeat === "off" ? "mdi:repeat-off" : "mdi:repeat", this.t("repeat"), () => this.call("repeat_set", { repeat: next }), {
          pressed: repeat !== "off",
        });
      }
      case "power":
        if (!(features & (F.TURN_ON | F.TURN_OFF))) return nothing;
        return button("mdi:power", this.t("power"), () => this.call(off ? "turn_on" : "turn_off"), { pressed: !off });
      default:
        return nothing;
    }
  }

  /** The volume row: mute, − and +, the slider and the percentage, as `controls` lists them. */
  private renderVolume(entity: HassEntity, features: number, controls: MediaControl[]): TemplateResult | typeof nothing {
    const a = entity.attributes;
    const parts: TemplateResult[] = [];
    const muted = !!a.is_volume_muted;
    const volume = Math.round(this.pendingVolume ?? (a.volume_level ?? 0) * 100);
    for (const control of controls) {
      if (control === "mute" && features & F.VOLUME_MUTE) {
        parts.push(html`<button class="ctl ${muted ? "on" : ""}" aria-label=${this.t("mute")} aria-pressed=${String(muted)} @click=${() => this.call("volume_mute", { is_volume_muted: !muted })}>
          <ha-icon .icon=${muted ? "mdi:volume-off" : "mdi:volume-high"}></ha-icon>
        </button>`);
      }
      if (control === "volume_buttons" && features & (F.VOLUME_STEP | F.VOLUME_SET)) {
        parts.push(html`<button class="ctl" aria-label=${this.t("volume_down")} @click=${() => this.call("volume_down")}><ha-icon icon="mdi:volume-minus"></ha-icon></button>`);
        parts.push(html`<button class="ctl" aria-label=${this.t("volume_up")} @click=${() => this.call("volume_up")}><ha-icon icon="mdi:volume-plus"></ha-icon></button>`);
      }
      if (control === "volume" && features & F.VOLUME_SET) {
        if (!controls.includes("mute")) parts.push(html`<ha-icon icon="mdi:volume-medium"></ha-icon>`);
        parts.push(html`<input
          class="volume"
          type="range"
          min="0"
          max="100"
          .value=${String(volume)}
          style="--p:${volume}%"
          aria-label=${this.t("volume")}
          @input=${(e: Event) => this.onVolume(e, false)}
          @change=${(e: Event) => this.onVolume(e, true)}
        />`);
        parts.push(html`<span class="percent">${volume} %</span>`);
      }
    }
    return parts.length ? html`<div class="row controls">${parts}</div>` : nothing;
  }

  /** The source and sound mode dropdowns. */
  private renderSelects(entity: HassEntity, features: number, controls: MediaControl[]): TemplateResult | typeof nothing {
    const a = entity.attributes;
    const selects: TemplateResult[] = [];
    for (const control of controls) {
      const spec =
        control === "source" && features & F.SELECT_SOURCE
          ? { list: a.source_list as string[] | undefined, value: a.source, service: "select_source", key: "source" }
          : control === "sound_mode" && features & F.SOUND_MODE
            ? { list: a.sound_mode_list as string[] | undefined, value: a.sound_mode, service: "select_sound_mode", key: "sound_mode" }
            : undefined;
      if (!spec?.list?.length) continue;
      selects.push(html`<span class="select"
        ><select
          class="dropdown"
          aria-label=${this.t(control)}
          data-value=${spec.value ?? ""}
          @change=${(e: Event) => this.call(spec.service, { [spec.key]: (e.target as HTMLSelectElement).value })}
        >
          ${spec.value === undefined ? html`<option value="" disabled>${this.t(control)}</option>` : nothing}
          ${spec.list.map((o) => html`<option value=${o}>${o}</option>`)}
        </select><ha-icon class="chevron" icon="mdi:chevron-down"></ha-icon
      ></span>`);
    }
    return selects.length ? html`<div class="selects controls">${selects}</div>` : nothing;
  }

  /** The speaker group row: one pill per `group_entities` player, on when it is in the group. */
  private renderGroup(entity: HassEntity, features: number): TemplateResult | typeof nothing {
    const ids = this.config!.group_entities ?? [];
    if (!ids.length || !(features & F.GROUPING)) return nothing;
    const members: string[] = entity.attributes.group_members ?? [];
    return html`<div class="group controls" role="group" aria-label=${this.t("group")}>
      ${ids.map((id) => {
        const joined = members.includes(id);
        const other = this.hass?.states[id];
        return html`<button class="speaker ${joined ? "on" : ""}" aria-pressed=${String(joined)} @click=${() => this.toggleGroupMember(id, joined)}>
          <ha-icon icon=${joined ? "mdi:speaker-multiple" : "mdi:speaker"}></ha-icon>${entityName(other) || id}
        </button>`;
      })}
    </div>`;
  }

  /** The progress bar with optional times. */
  private renderProgress(entity: HassEntity, features: number): TemplateResult | typeof nothing {
    const c = this.config!;
    const duration = entity.attributes.media_duration;
    const position = mediaPosition(entity);
    if (!c.show_progress || typeof duration !== "number" || !duration || position === undefined) return nothing;
    const seekable = c.seekable !== false && !!(features & F.SEEK);
    const percent = Math.min(100, (position / duration) * 100);
    return html`<div class="progress ${c.show_times ? "with-times" : ""}">
      <div
        class="seek ${seekable ? "seekable" : ""}"
        role=${seekable ? "slider" : "progressbar"}
        aria-label=${this.t("seek")}
        aria-valuemin="0"
        aria-valuemax=${Math.round(duration)}
        aria-valuenow=${Math.round(position)}
        aria-valuetext=${formatPlayTime(position)}
        @click=${seekable ? (e: MouseEvent) => this.seek(e, duration) : nothing}
      >
        <div class="track"><i class="bar" style="width:${percent}%"></i></div>
      </div>
      ${c.show_times ? html`<div class="times"><span>${formatPlayTime(position)}</span><span>${formatPlayTime(duration)}</span></div>` : nothing}
    </div>`;
  }

  protected override render() {
    const c = this.config!;
    const hass = this.hass;
    const entity = this.stateObj();
    if (!entity || !hass) {
      return html`<ha-card class="unavailable"><div class="top"><div class="texts"><span class="title">${c.name ?? c.entity ?? ""}</span></div></div></ha-card>`;
    }
    const a = entity.attributes;
    const features = Number(a.supported_features ?? 0);
    const unavailable = isUnavailable(entity);
    const name = c.name !== undefined ? this.text(c.name) : entityName(entity);
    const icon = c.icon ? this.text(c.icon) : undefined;
    const picture: string | undefined = a.entity_picture_local ?? a.entity_picture;
    const title = a.media_title || name;
    const artist = [a.media_artist ?? a.media_series_title, a.media_album_name].filter(Boolean).join(" · ");
    const controls = c.controls ?? [];
    const transport = controls.filter((x) => TRANSPORT.includes(x));
    const cardGestures = gestures({ onAction: (kind) => this.act(this.cardActions(), kind), hasDoubleTap: () => TesseraElement.hasDoubleTap(this.cardActions()) });

    return html`${this.renderUserStyles()}
      <ha-card class=${unavailable ? "unavailable" : ""}>
        ${c.artwork_as_background && picture ? html`<div class="bg" style="background-image:url('${picture}')"></div>` : nothing}
        ${c.show_header
          ? html`<div class="header">
              ${c.show_icon === false
                ? nothing
                : icon
                  ? html`<ha-icon class="icon" .icon=${icon}></ha-icon>`
                  : html`<ha-state-icon class="icon" .hass=${hass} .stateObj=${entity}></ha-state-icon>`}
              <span class="name" role="button" tabindex="0" ${cardGestures}>${c.show_name === false ? "" : name}</span>
              ${c.show_state === false ? nothing : html`<span class="meta">${formatState(hass, entity)}</span>`}
            </div>`
          : nothing}
        <div class="top">
          ${c.show_artwork && !c.artwork_as_background
            ? html`<div class="art" role="button" tabindex="0" aria-label=${name} ${cardGestures}>
                ${picture ? html`<img src=${picture} alt="" />` : html`<ha-state-icon .hass=${hass} .stateObj=${entity}></ha-state-icon>`}
              </div>`
            : nothing}
          <div class="texts" ${c.show_artwork && !c.artwork_as_background ? nothing : cardGestures}>
            <span class="title">${title}</span>
            ${artist ? html`<span class="artist">${artist}</span>` : nothing}
            ${!c.show_header && !a.media_title && c.show_state !== false ? html`<span class="artist">${formatState(hass, entity)}</span>` : nothing}
            ${c.show_source && a.source ? html`<span class="source"><ha-icon icon="mdi:speaker"></ha-icon>${a.source}</span>` : nothing}
          </div>
          ${c.preset === "small" ? html`<div class="transport controls">${transport.map((x) => this.renderTransport(x, entity, features))}</div>` : nothing}
        </div>
        ${this.renderProgress(entity, features)}
        ${c.preset !== "small" && transport.length ? html`<div class="transport controls">${transport.map((x) => this.renderTransport(x, entity, features))}</div>` : nothing}
        ${this.renderVolume(entity, features, controls)} ${this.renderSelects(entity, features, controls)} ${this.renderGroup(entity, features)}
      </ha-card>`;
  }
}
