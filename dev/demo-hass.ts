// A fake Home Assistant for the demo page: entities that react to services, history, statistics and templates.
import type { HassConnection, HassEntity, HomeAssistant } from "../src/shared/types";

/** An entity state with the given attributes, changed just now. */
function e(entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  const now = new Date().toISOString();
  return { entity_id, state, attributes, last_changed: now, last_updated: now };
}

const TRACKS = [
  { title: "Northern Lights", artist: "Aurora Trio", album: "Polar Nights", duration: 214 },
  { title: "Glass City", artist: "The Mosaics", album: "Tiles", duration: 187 },
  { title: "Slow River", artist: "Delta Blue", album: "Currents", duration: 242 },
];

/** The demo's entities: generic names only, enough for every card in the demo. */
export function demoStates(): Record<string, HassEntity> {
  const list = [
    e("light.living_room", "on", { friendly_name: "Living room", brightness: 178, color_mode: "rgb", rgb_color: [255, 170, 90], supported_color_modes: ["rgb"] }),
    e("light.kitchen", "off", { friendly_name: "Kitchen", supported_color_modes: ["brightness"] }),
    e("light.desk", "on", { friendly_name: "Desk lamp", brightness: 90, supported_color_modes: ["brightness"] }),
    e("switch.coffee_machine", "off", { friendly_name: "Coffee machine", icon: "mdi:coffee-maker" }),
    e("fan.bedroom", "on", { friendly_name: "Bedroom fan", percentage: 40, percentage_step: 10, supported_features: 1 }),
    e("cover.blinds", "open", { friendly_name: "Blinds", current_position: 70, supported_features: 15, device_class: "blind" }),
    e("sensor.living_room_temperature", "21.8", { friendly_name: "Living room temperature", unit_of_measurement: "°C", device_class: "temperature", state_class: "measurement" }),
    e("sensor.living_room_humidity", "46", { friendly_name: "Living room humidity", unit_of_measurement: "%", device_class: "humidity", state_class: "measurement" }),
    e("sensor.bedroom_temperature", "19.6", { friendly_name: "Bedroom temperature", unit_of_measurement: "°C", device_class: "temperature", state_class: "measurement" }),
    e("sensor.outdoor_temperature", "8.4", { friendly_name: "Outdoor temperature", unit_of_measurement: "°C", device_class: "temperature", state_class: "measurement" }),
    e("sensor.power", "1240", { friendly_name: "Power", unit_of_measurement: "W", device_class: "power", state_class: "measurement" }),
    e("sensor.glucose", "11.2", { friendly_name: "Glucose", unit_of_measurement: "mmol/L", state_class: "measurement", icon: "mdi:water" }),
    e("binary_sensor.glucose_high", "on", { friendly_name: "Glucose high" }),
    e("binary_sensor.front_door", "off", { friendly_name: "Front door", device_class: "door" }),
    e("input_boolean.guest_mode", "off", { friendly_name: "Guest mode", icon: "mdi:account-multiple" }),
    e("input_number.target_humidity", "45", { friendly_name: "Target humidity", min: 30, max: 70, step: 1, unit_of_measurement: "%", icon: "mdi:water-percent" }),
    e("input_select.season", "winter", { friendly_name: "Season", options: ["winter", "summer", "auto"], icon: "mdi:sun-snowflake-variant" }),
    e("select.vacuum_power", "standard", { friendly_name: "Suction", options: ["quiet", "standard", "strong", "turbo"] }),
    e("climate.living_room", "heat", {
      friendly_name: "Living room",
      hvac_modes: ["off", "heat", "cool", "heat_cool", "dry", "fan_only"],
      current_temperature: 21.8,
      temperature: 22.5,
      min_temp: 16,
      max_temp: 30,
      target_temp_step: 0.5,
      fan_modes: ["auto", "low", "medium", "high"],
      fan_mode: "auto",
      preset_modes: ["none", "eco", "boost", "sleep"],
      preset_mode: "none",
      swing_modes: ["off", "vertical", "horizontal", "both"],
      swing_mode: "off",
      hvac_action: "heating",
      supported_features: 1 | 2 | 8 | 16 | 32 | 128 | 256,
    }),
    e("media_player.living_room_speaker", "playing", {
      friendly_name: "Living room speaker",
      volume_level: 0.35,
      is_volume_muted: false,
      media_title: TRACKS[0].title,
      media_artist: TRACKS[0].artist,
      media_album_name: TRACKS[0].album,
      media_duration: TRACKS[0].duration,
      media_position: 42,
      media_position_updated_at: new Date().toISOString(),
      shuffle: false,
      repeat: "off",
      source: "Streaming",
      source_list: ["Streaming", "Radio", "TV"],
      supported_features: 1 | 2 | 4 | 8 | 16 | 32 | 128 | 256 | 1024 | 2048 | 4096 | 16384 | 32768 | 262144,
    }),
    e("timer.laundry", "active", { friendly_name: "Laundry", duration: "1:00:00", remaining: "0:35:00", finishes_at: new Date(Date.now() + 35 * 60_000).toISOString() }),
    e("weather.home", "partlycloudy", { friendly_name: "Home", temperature: 8.4, temperature_unit: "°C" }),
    e("todo.shopping", "3", { friendly_name: "Shopping list", icon: "mdi:cart" }),
    e("person.alex", "home", { friendly_name: "Alex" }),
  ];
  return Object.fromEntries(list.map((x) => [x.entity_id, x]));
}

/** HA's unit-aware state text, close enough for the demo. */
function formatState(entity: HassEntity, state = entity.state): string {
  const unit = entity.attributes.unit_of_measurement as string | undefined;
  const n = Number(state);
  if (state !== "" && Number.isFinite(n)) {
    const text = new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(n);
    return unit ? `${text} ${unit}` : text;
  }
  const words: Record<string, string> = { on: "On", off: "Off", heat: "Heat", cool: "Cool", heat_cool: "Heat/Cool", dry: "Dry", fan_only: "Fan only", auto: "Auto", open: "Open", closed: "Closed", playing: "Playing", paused: "Paused", idle: "Idle", home: "Home", not_home: "Away", active: "Active", partlycloudy: "Partly cloudy", unavailable: "Unavailable" };
  return words[state] ?? state.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** A deterministic wave around a value, so history looks alive but the same on every load. */
function wave(base: number, t: number, amplitude: number, seed: number): number {
  const h = t / 3_600_000;
  return base + amplitude * (Math.sin(h / 3 + seed) * 0.7 + Math.sin(h * 1.3 + seed * 2) * 0.3);
}

const seedOf = (id: string) => [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 10;

type Listener = (hass: HomeAssistant) => void;

/**
 * The demo's `hass`: a new object after every change, as HA does. Services change the entities; history and
 * statistics come from a wave around the current value; templates support `states()`, `state_attr()`,
 * `is_state()` and the `float`, `int` and `round` filters.
 */
export class DemoHass {
  states = demoStates();
  dark = false;
  private listeners = new Set<Listener>();
  private templates = new Set<{ template: string; callback: (m: { result: unknown }) => void; last?: unknown }>();
  current!: HomeAssistant;

  constructor() {
    this.current = this.build();
    // Media position and timer keep moving.
    setInterval(() => this.tickMedia(), 1000);
  }

  /** Calls `listener` with every new `hass`. */
  subscribe(listener: Listener): void {
    this.listeners.add(listener);
    listener(this.current);
  }

  /** Replaces one entity, as a state change in HA. */
  setState(id: string, state: string, attributes?: Record<string, unknown>): void {
    const old = this.states[id];
    const now = new Date().toISOString();
    this.states = {
      ...this.states,
      [id]: { entity_id: id, state, attributes: attributes ?? old?.attributes ?? {}, last_changed: old?.state === state ? old.last_changed : now, last_updated: now },
    };
    this.publish();
  }

  /** Changes some attributes of an entity. */
  private patch(id: string, attributes: Record<string, unknown>, state?: string): void {
    const old = this.states[id];
    if (!old) return;
    this.setState(id, state ?? old.state, { ...old.attributes, ...attributes });
  }

  /** Builds a new `hass` and hands it to every card and template. */
  publish(): void {
    this.current = this.build();
    for (const l of this.listeners) l(this.current);
    for (const t of this.templates) this.renderTemplate(t);
  }

  /** A new `hass` object over the current states, with services, websocket calls and formatters. */
  private build(): HomeAssistant {
    const connection: HassConnection = {
      subscribeMessage: async <T>(callback: (m: T) => void, message: Record<string, unknown>) => {
        const sub = { template: String(message.template ?? ""), callback: callback as (m: { result: unknown }) => void, last: undefined as unknown };
        this.templates.add(sub);
        this.renderTemplate(sub);
        return async () => {
          this.templates.delete(sub);
        };
      },
    };
    return {
      states: this.states,
      connection,
      language: "en",
      locale: { language: "en", time_format: "24" },
      user: { id: "demo", name: "Demo", is_admin: true },
      themes: { darkMode: this.dark },
      config: { unit_system: { temperature: "°C" } },
      callService: async (domain, service, data) => this.callService(domain, service, data ?? {}),
      callWS: async <T>(message: Record<string, unknown>) => this.callWS(message) as T,
      formatEntityState: formatState,
      formatEntityAttributeValue: (entity, attribute, value) => {
        const v = value ?? entity.attributes[attribute];
        return typeof v === "string" ? formatState(entity, v) : String(v ?? "");
      },
      formatEntityAttributeName: (_entity, attribute) => attribute.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()),
    };
  }

  /** Renders a subscribed template and sends the result when it changed. */
  private renderTemplate(sub: { template: string; callback: (m: { result: unknown }) => void; last?: unknown }): void {
    const result = this.evaluate(sub.template);
    if (result === sub.last) return;
    sub.last = result;
    // HA answers asynchronously.
    setTimeout(() => sub.callback({ result }), 0);
  }

  /** A tiny Jinja subset: enough for the demo's templates. */
  evaluate(template: string): string {
    return template.replace(/\{\{([\s\S]*?)\}\}/g, (_, expr: string) => {
      const [head, ...filters] = expr.split("|").map((p) => p.trim());
      let value: unknown = head;
      let m: RegExpMatchArray | null;
      if ((m = head.match(/^states\(\s*['"]([^'"]+)['"]\s*\)$/))) value = this.states[m[1]]?.state ?? "unknown";
      else if ((m = head.match(/^state_attr\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)$/))) value = this.states[m[1]]?.attributes[m[2]] ?? "";
      else if ((m = head.match(/^is_state\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)$/))) value = this.states[m[1]]?.state === m[2];
      else if ((m = head.match(/^['"](.*)['"]$/))) value = m[1];
      for (const f of filters) {
        const [name, arg] = [f.replace(/\(.*$/, ""), f.match(/\(([^)]*)\)/)?.[1]];
        if (name === "float") value = Number.isFinite(Number(value)) ? Number(value) : Number(arg ?? 0);
        else if (name === "int") value = Math.trunc(Number(value) || Number(arg ?? 0));
        else if (name === "round") value = Number(Number(value).toFixed(Number(arg ?? 0)));
        else if (name === "string") value = String(value);
        else if (name === "upper") value = String(value).toUpperCase();
        else if (name.startsWith("replace")) {
          const [a, b] = (arg ?? "").split(",").map((s) => s.trim().replace(/^['"]|['"]$/g, ""));
          value = String(value).split(a).join(b ?? "");
        }
      }
      return String(value);
    });
  }

  /** History and statistics around the current value of each entity. */
  private callWS(message: Record<string, unknown>): unknown {
    const start = Date.parse(String(message.start_time));
    const end = message.end_time ? Date.parse(String(message.end_time)) : Date.now();
    if (message.type === "history/history_during_period") {
      const out: Record<string, { s: string; lu: number; a?: Record<string, unknown> }[]> = {};
      for (const id of (message.entity_ids as string[]) ?? []) {
        const entity = this.states[id];
        if (!entity) continue;
        const base = Number(entity.state);
        const rows: { s: string; lu: number }[] = [];
        if (Number.isFinite(base)) {
          const amp = Math.max(Math.abs(base) * 0.25, 1.5);
          for (let t = start; t < end; t += 10 * 60_000) rows.push({ s: wave(base, t, amp, seedOf(id)).toFixed(2), lu: t / 1000 });
        } else {
          for (let t = start, on = false; t < end; t += 2.5 * 3_600_000, on = !on) rows.push({ s: on ? "on" : "off", lu: t / 1000 });
        }
        rows.push({ s: entity.state, lu: Date.now() / 1000 - 60 });
        out[id] = rows;
      }
      return out;
    }
    if (message.type === "recorder/statistics_during_period") {
      const step = { "5minute": 300_000, hour: 3_600_000, day: 86_400_000, week: 604_800_000, month: 2_592_000_000 }[String(message.period)] ?? 3_600_000;
      const out: Record<string, Record<string, number>[]> = {};
      for (const id of (message.statistic_ids as string[]) ?? []) {
        const base = Number(this.states[id]?.state);
        if (!Number.isFinite(base)) continue;
        const amp = Math.max(Math.abs(base) * 0.25, 1.5);
        const rows = [];
        for (let t = Math.floor(start / step) * step; t < end; t += step) {
          const mean = wave(base, t, amp, seedOf(id));
          rows.push({ start: t, end: t + step, mean, min: mean - amp * 0.2, max: mean + amp * 0.2, sum: mean, state: mean, change: amp * 0.05 });
        }
        out[id] = rows;
      }
      return out;
    }
    return {};
  }

  /** What the demo's services do to its entities. */
  private async callService(domain: string, service: string, data: Record<string, unknown>): Promise<void> {
    const ids = ([] as string[]).concat((data.entity_id as string | string[] | undefined) ?? []);
    for (const id of ids) this.apply(id, domain, service, data);
    if (!ids.length) window.dispatchEvent(new CustomEvent("demo-toast", { detail: `${domain}.${service}` }));
  }

  /** Applies one service call to one entity. */
  private apply(id: string, domain: string, service: string, data: Record<string, unknown>): void {
    const entity = this.states[id];
    if (!entity) return;
    const a = entity.attributes;
    const on = (state: string, attrs: Record<string, unknown> = {}) => this.patch(id, attrs, state);
    switch (`${domain}.${service}`) {
      case "homeassistant.toggle":
      case `${domain}.toggle`: {
        const off = ["off", "closed", "idle", "paused"].includes(entity.state);
        if (id.startsWith("cover.")) on(off ? "open" : "closed", { current_position: off ? 100 : 0 });
        else if (id.startsWith("media_player.")) on(entity.state === "playing" ? "paused" : "playing");
        else on(off ? "on" : "off", id.startsWith("light.") && off ? { brightness: a.brightness ?? 200 } : {});
        return;
      }
      case "homeassistant.turn_on":
      case `${domain}.turn_on`: {
        if (domain === "climate") return on(String(a.hvac_modes && (a.hvac_modes as string[]).includes("heat") ? "heat" : "auto"));
        if (domain === "media_player") return on("playing");
        const brightness = data.brightness ?? (data.brightness_pct !== undefined ? Math.round(Number(data.brightness_pct) * 2.55) : a.brightness ?? 200);
        return on("on", domain === "light" ? { brightness } : data.percentage !== undefined ? { percentage: data.percentage } : {});
      }
      case "homeassistant.turn_off":
      case `${domain}.turn_off`:
        return on("off");
      case "input_number.set_value":
      case "number.set_value":
        return on(String(data.value));
      case "input_select.select_option":
      case "select.select_option":
        return on(String(data.option));
      case "fan.set_percentage":
        return on(Number(data.percentage) > 0 ? "on" : "off", { percentage: data.percentage });
      case "cover.set_cover_position":
        return on(Number(data.position) > 0 ? "open" : "closed", { current_position: data.position });
      case "cover.open_cover":
        return on("open", { current_position: 100 });
      case "cover.close_cover":
        return on("closed", { current_position: 0 });
      case "climate.set_temperature": {
        const { entity_id: _id, hvac_mode, ...temps } = data;
        return on(String(hvac_mode ?? entity.state), temps);
      }
      case "climate.set_hvac_mode":
        return on(String(data.hvac_mode), { hvac_action: data.hvac_mode === "off" ? "off" : data.hvac_mode === "cool" ? "cooling" : "heating" });
      case "climate.set_fan_mode":
        return this.patch(id, { fan_mode: data.fan_mode });
      case "climate.set_preset_mode":
        return this.patch(id, { preset_mode: data.preset_mode });
      case "climate.set_swing_mode":
        return this.patch(id, { swing_mode: data.swing_mode });
      case "media_player.media_play_pause":
        return on(entity.state === "playing" ? "paused" : "playing", { media_position: this.position(entity), media_position_updated_at: new Date().toISOString() });
      case "media_player.media_play":
        return on("playing", { media_position_updated_at: new Date().toISOString() });
      case "media_player.media_pause":
        return on("paused", { media_position: this.position(entity), media_position_updated_at: new Date().toISOString() });
      case "media_player.media_next_track":
      case "media_player.media_previous_track": {
        const i = TRACKS.findIndex((t) => t.title === a.media_title);
        const next = TRACKS[(i + (service === "media_next_track" ? 1 : TRACKS.length - 1)) % TRACKS.length];
        return this.patch(id, { media_title: next.title, media_artist: next.artist, media_album_name: next.album, media_duration: next.duration, media_position: 0, media_position_updated_at: new Date().toISOString() });
      }
      case "media_player.media_seek":
        return this.patch(id, { media_position: data.seek_position, media_position_updated_at: new Date().toISOString() });
      case "media_player.volume_set":
        return this.patch(id, { volume_level: data.volume_level });
      case "media_player.volume_up":
      case "media_player.volume_down":
        return this.patch(id, { volume_level: Math.min(1, Math.max(0, Number(a.volume_level ?? 0) + (service === "volume_up" ? 0.05 : -0.05))) });
      case "media_player.volume_mute":
        return this.patch(id, { is_volume_muted: data.is_volume_muted });
      case "media_player.shuffle_set":
        return this.patch(id, { shuffle: data.shuffle });
      case "media_player.repeat_set":
        return this.patch(id, { repeat: data.repeat });
      case "media_player.select_source":
        return this.patch(id, { source: data.source });
      case "timer.start":
        return on("active", { finishes_at: new Date(Date.now() + 3_600_000).toISOString() });
      default:
        window.dispatchEvent(new CustomEvent("demo-toast", { detail: `${domain}.${service} → ${id}` }));
    }
  }

  /** Where a media player is now. */
  private position(entity: HassEntity): number {
    const a = entity.attributes;
    const base = Number(a.media_position ?? 0);
    if (entity.state !== "playing") return base;
    return base + (Date.now() - Date.parse(String(a.media_position_updated_at))) / 1000;
  }

  /** Starts the next track when one ends. */
  private tickMedia(): void {
    const player = this.states["media_player.living_room_speaker"];
    if (player?.state === "playing" && this.position(player) >= Number(player.attributes.media_duration)) {
      this.apply(player.entity_id, "media_player", "media_next_track", {});
    }
  }
}
