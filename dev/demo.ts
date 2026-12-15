// The demo page: every Tessera card on a fake Home Assistant, with the theme, light and dark mode and YAML editing.
import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import { property, state } from "lit/decorators.js";
import { parse, stringify } from "yaml";
import "../src/tessera";
import { domainOf } from "../src/shared/colors";
import type { HassEntity, HomeAssistant } from "../src/shared/types";
import { SECTIONS } from "./demo-cards";
import { DemoHass } from "./demo-hass";
import { ICONS } from "./icons.generated";
import { THEME } from "./theme.generated";

/* ---------- stand-ins for HA's elements ---------- */

/** `ha-icon`: draws an mdi icon from the bundled set. */
class DemoIcon extends LitElement {
  @property() icon?: string;
  static override styles = css`
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--mdc-icon-size, 24px);
      height: var(--mdc-icon-size, 24px);
      vertical-align: middle;
      flex: none;
    }
    svg {
      width: 100%;
      height: 100%;
      fill: currentColor;
    }
  `;
  protected override render() {
    const path = ICONS[(this.icon ?? "").replace(/^mdi:/, "")] ?? ICONS["help-circle-outline"];
    return html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d=${path ?? ""}></path></svg>`;
  }
}

/** Default icons per domain, as HA's `ha-state-icon` picks them. */
const DOMAIN_ICONS: Record<string, string> = {
  light: "mdi:lightbulb",
  switch: "mdi:toggle-switch-variant",
  fan: "mdi:fan",
  cover: "mdi:blinds",
  climate: "mdi:thermostat",
  media_player: "mdi:speaker",
  sensor: "mdi:eye",
  binary_sensor: "mdi:checkbox-blank-circle-outline",
  input_select: "mdi:format-list-bulleted",
  select: "mdi:format-list-bulleted",
  input_number: "mdi:ray-vertex",
  timer: "mdi:timer-outline",
  person: "mdi:account",
  weather: "mdi:weather-partly-cloudy",
};
const CLASS_ICONS: Record<string, string> = { temperature: "mdi:thermometer", humidity: "mdi:water-percent", power: "mdi:flash", door: "mdi:door-closed", blind: "mdi:blinds" };

/** `ha-state-icon`: the entity's own icon, else one for its device class or domain. */
class DemoStateIcon extends LitElement {
  @property({ attribute: false }) stateObj?: HassEntity;
  @property({ attribute: false }) hass?: HomeAssistant;
  @property() icon?: string;
  static override styles = css`
    :host {
      display: inline-flex;
    }
  `;
  protected override render() {
    const s = this.stateObj;
    const icon = this.icon ?? (s?.attributes.icon as string | undefined) ?? CLASS_ICONS[String(s?.attributes.device_class)] ?? DOMAIN_ICONS[s ? domainOf(s.entity_id) : ""] ?? "mdi:bookmark";
    return html`<ha-icon .icon=${icon}></ha-icon>`;
  }
}

/** `ha-card`: HA's card surface, from the same theme variables. */
class DemoCard extends LitElement {
  static override styles = css`
    :host {
      display: block;
      position: relative;
      box-sizing: border-box;
      height: 100%;
      background: var(--ha-card-background, var(--card-background-color, #fff));
      -webkit-backdrop-filter: var(--ha-card-backdrop-filter, none);
      backdrop-filter: var(--ha-card-backdrop-filter, none);
      border-radius: var(--ha-card-border-radius, 12px);
      border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--divider-color, #e0e0e0));
      box-shadow: var(--ha-card-box-shadow, none);
      color: var(--primary-text-color);
      transition: all 0.3s ease-out;
    }
  `;
  protected override render() {
    return html`<slot></slot>`;
  }
}

/** A plain tile with Tessera features, standing in for HA's tile card. */
class DemoTile extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private config?: { entity: string; name?: string; features?: Record<string, unknown>[] };
  private features: (HTMLElement & { hass?: HomeAssistant; context?: unknown; setConfig(c: unknown): void })[] = [];
  static override styles = css`
    .head {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
    }
    .icon {
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      color: var(--feature-color);
      background: color-mix(in srgb, var(--feature-color) 20%, transparent);
    }
    .name {
      font-weight: 500;
      font-size: 14px;
    }
    .state {
      font-size: 12px;
      color: var(--secondary-text-color);
    }
    .features {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 0 12px 12px;
      --feature-height: 42px;
      --feature-border-radius: 12px;
      --feature-button-spacing: 12px;
    }
  `;
  setConfig(config: NonNullable<DemoTile["config"]>): void {
    this.config = config;
    this.features = (config.features ?? []).map((f) => {
      const el = document.createElement(String(f.type).replace("custom:", "")) as DemoTile["features"][number];
      el.setConfig(f);
      el.context = { entity_id: config.entity };
      return el;
    });
  }
  getGridOptions() {
    return { columns: 6, rows: "auto" };
  }
  protected override willUpdate(): void {
    for (const f of this.features) f.hass = this.hass;
  }
  protected override render() {
    const s = this.hass?.states[this.config?.entity ?? ""];
    if (!s || !this.hass) return nothing;
    const on = !["off", "closed", "idle", "unavailable"].includes(s.state);
    const color = s.entity_id.startsWith("light.") ? "var(--state-light-active-color, #ff9800)" : s.entity_id.startsWith("climate.") ? `var(--state-climate-${s.state}-color, var(--state-icon-color))` : "var(--state-icon-color)";
    return html`<ha-card style="--feature-color:${on ? color : "var(--state-inactive-color, #888)"}">
      <div class="head">
        <span class="icon"><ha-state-icon .stateObj=${s}></ha-state-icon></span>
        <div>
          <div class="name">${this.config?.name ?? s.attributes.friendly_name}</div>
          <div class="state">${this.hass.formatEntityState?.(s)}</div>
        </div>
      </div>
      <div class="features">${this.features}</div>
    </ha-card>`;
  }
}

customElements.define("ha-icon", DemoIcon);
customElements.define("ha-state-icon", DemoStateIcon);
customElements.define("ha-card", DemoCard);
customElements.define("demo-tile", DemoTile);

/* ---------- theme ---------- */

/** Sets the Tessera theme (or none, to see the cards on HA's defaults) and the mode on the page. */
function applyTheme(on: boolean, dark: boolean): void {
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  for (const name of [...root.style]) if (name.startsWith("--")) root.style.removeProperty(name);
  if (!on) return;
  const { modes, ...shared } = THEME;
  const vars = { ...shared, ...(modes?.[dark ? "dark" : "light"] ?? {}) };
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(`--${name}`, String(value));
  // HA derives rgb-* triplets from hex theme colours.
  for (const [name, value] of Object.entries(vars)) {
    const m = /^#([0-9a-f]{6})$/i.exec(String(value));
    if (m) root.style.setProperty(`--rgb-${name}`, [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).join(", "));
  }
}

/* ---------- the page ---------- */

type CardElement = HTMLElement & {
  hass?: HomeAssistant;
  setConfig(config: Record<string, unknown>): void;
  getGridOptions?: () => { columns?: number | "full"; rows?: number | "auto" };
};

/** One card on the page: the element, its YAML, and whether its editor is open. */
interface Slot {
  yaml: string;
  element?: CardElement;
  error?: string;
  editing: boolean;
  hidden: boolean;
}

/** The demo page: sections of cards, a theme switch, a YAML editor per card and an entity editor. */
class TesseraDemo extends LitElement {
  private hassSource = new DemoHass();
  @state() private hass?: HomeAssistant;
  @state() private slots: Slot[][] = SECTIONS.map((s) => s.cards.map((yaml) => ({ yaml, editing: false, hidden: false })));
  // `?theme=default` and `?mode=dark|light` pick the look, for links to one setting.
  private params = new URLSearchParams(location.search);
  @state() private themed = this.params.get("theme") !== "default";
  @state() private dark = this.params.has("mode") ? this.params.get("mode") === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  @state() private toast = "";
  @state() private entity = "light.living_room";
  private toastTimer?: ReturnType<typeof setTimeout>;

  static override styles = css`
    :host {
      display: block;
      min-height: 100vh;
      color: var(--primary-text-color);
      font-family: var(--ha-font-family-body, Roboto, system-ui, sans-serif);
    }
    header {
      position: sticky;
      top: 0;
      z-index: 4;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      padding: 12px 20px;
      background: var(--app-header-background-color, var(--primary-color));
      color: var(--app-header-text-color, #fff);
      -webkit-backdrop-filter: var(--ha-card-backdrop-filter, none);
      backdrop-filter: var(--ha-card-backdrop-filter, none);
    }
    header h1 {
      font-size: 20px;
      margin: 0;
      flex: 1;
    }
    header a {
      color: inherit;
    }
    .switch {
      display: inline-flex;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.18);
      padding: 3px;
    }
    .switch button {
      border: none;
      background: none;
      color: inherit;
      font: inherit;
      padding: 6px 12px;
      border-radius: 999px;
      cursor: pointer;
    }
    .switch button.on {
      background: rgba(255, 255, 255, 0.3);
      font-weight: 700;
    }
    main {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
      gap: 24px;
      padding: 20px;
      align-items: start;
    }
    section h2 {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 18px;
      margin: 4px 4px 12px;
    }
    section h2 ha-icon {
      color: var(--primary-color);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(12, 1fr);
      grid-auto-rows: minmax(56px, auto);
      gap: 8px;
    }
    .cell {
      position: relative;
      min-width: 0;
    }
    .cell.hidden {
      display: none;
    }
    .edit {
      position: absolute;
      top: -6px;
      right: -6px;
      z-index: 2;
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: 1px solid var(--divider-color);
      background: var(--card-background-color);
      color: var(--secondary-text-color);
      cursor: pointer;
      opacity: 0;
      --mdc-icon-size: 16px;
    }
    .cell:hover .edit,
    .edit:focus-visible,
    .cell.editing .edit {
      opacity: 1;
    }
    .editor {
      grid-column: 1 / -1;
      display: grid;
      gap: 6px;
    }
    textarea {
      width: 100%;
      box-sizing: border-box;
      min-height: 160px;
      font: 12px/1.5 ui-monospace, monospace;
      border-radius: 10px;
      border: 1px solid var(--divider-color);
      background: var(--secondary-background-color);
      color: var(--primary-text-color);
      padding: 10px;
    }
    .row {
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .row button,
    .states button {
      border: 1px solid var(--divider-color);
      background: var(--card-background-color);
      color: var(--primary-text-color);
      border-radius: 8px;
      padding: 6px 12px;
      cursor: pointer;
      font: inherit;
    }
    .error {
      color: var(--error-color);
      font-size: 12px;
    }
    .hidden-note {
      grid-column: 1 / -1;
      font-size: 12px;
      color: var(--secondary-text-color);
      padding: 4px;
    }
    .states {
      display: grid;
      gap: 8px;
      padding: 16px;
    }
    .states select,
    .states input {
      font: inherit;
      padding: 6px 8px;
      border-radius: 8px;
      border: 1px solid var(--divider-color);
      background: var(--secondary-background-color);
      color: var(--primary-text-color);
    }
    .toast {
      position: fixed;
      left: 50%;
      bottom: 20px;
      transform: translateX(-50%);
      z-index: 10;
      padding: 10px 18px;
      border-radius: 12px;
      background: var(--primary-text-color);
      color: var(--card-background-color);
      font-size: 14px;
    }
  `;

  override connectedCallback(): void {
    super.connectedCallback();
    applyTheme(this.themed, this.dark);
    this.hassSource.dark = this.dark;
    this.hassSource.subscribe((hass) => (this.hass = hass));
    // HA's own handlers for what cards ask for.
    window.addEventListener("demo-toast", (e) => this.showToast(String((e as CustomEvent).detail)));
    this.addEventListener("hass-action", (e) => this.onAction(e as CustomEvent));
    this.addEventListener("hass-notification", (e) => this.showToast((e as CustomEvent).detail.message));
    this.addEventListener("hass-more-info", (e) => this.showMoreInfo((e as CustomEvent).detail.entityId));
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has("slots") || !this.slots.flat().every((s) => s.element || s.error)) this.buildMissing();
    if (changed.has("hass")) for (const s of this.slots.flat()) if (s.element) s.element.hass = this.hass;
  }

  /** Creates the elements of slots that have none (first load, or after a YAML change). */
  private buildMissing(): void {
    for (const slot of this.slots.flat()) {
      if (slot.element || slot.error) continue;
      try {
        const config = parse(slot.yaml) as Record<string, unknown>;
        const tag = String(config?.type ?? "").replace(/^custom:/, "");
        if (!customElements.get(tag)) throw new Error(`Unknown card type: ${config?.type}`);
        const el = document.createElement(tag) as CardElement;
        el.setConfig(config);
        el.hass = this.hass;
        el.addEventListener("card-visibility-changed", (e) => {
          slot.hidden = !(e as CustomEvent).detail.value;
          this.requestUpdate();
        });
        slot.element = el;
      } catch (error) {
        slot.error = String((error as Error).message ?? error);
      }
    }
  }

  /** What HA does with a card's action. */
  private onAction(ev: CustomEvent): void {
    const { config, action } = ev.detail as { config: Record<string, any>; action: string };
    const a = config[`${action}_action`] ?? (action === "tap" ? { action: "more-info" } : undefined);
    if (!a) return;
    const entity = a.entity ?? config.entity;
    switch (a.action) {
      case "toggle":
        if (entity) void this.hass?.callService("homeassistant", "toggle", { entity_id: entity });
        break;
      case "perform-action":
      case "call-service": {
        const [domain, service] = String(a.perform_action ?? a.service).split(".");
        void this.hass?.callService(domain, service, { ...(a.data ?? a.service_data ?? {}), ...(a.target ?? {}) });
        break;
      }
      case "navigate":
        if (String(a.navigation_path).startsWith("#")) {
          history.pushState(null, "", a.navigation_path);
          window.dispatchEvent(new Event("location-changed"));
        } else this.showToast(`Navigate to ${a.navigation_path}`);
        break;
      case "url":
        window.open(a.url_path, "_blank", "noopener");
        break;
      case "more-info":
        this.showMoreInfo(entity);
        break;
      case "none":
        break;
      default:
        this.showToast(`Action: ${a.action}`);
    }
  }

  /** HA would open the more-info dialog; the demo opens the entity editor on that entity. */
  private showMoreInfo(entityId?: string): void {
    if (!entityId) return;
    this.entity = entityId;
    this.showToast(`More info: ${entityId} (edit it at the bottom of the page)`);
  }

  private showToast(message: string): void {
    this.toast = message;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = ""), 3000);
  }

  private setTheme(themed: boolean, dark: boolean): void {
    this.themed = themed;
    this.dark = dark;
    applyTheme(themed, dark);
    this.hassSource.dark = dark;
    this.hassSource.publish();
    const url = new URL(location.href);
    url.searchParams.set("theme", themed ? "tessera" : "default");
    url.searchParams.set("mode", dark ? "dark" : "light");
    history.replaceState(history.state, "", url);
  }

  /** A changed YAML rebuilds the card, as HA's editor does. */
  private onYaml(slot: Slot, value: string): void {
    slot.yaml = value;
    slot.element = undefined;
    slot.error = undefined;
    slot.hidden = false;
    this.slots = [...this.slots];
  }

  private renderCell(slot: Slot) {
    const grid = slot.element?.getGridOptions?.();
    const columns = grid?.columns === "full" || !grid?.columns ? 12 : Math.min(12, Number(grid.columns));
    const rows = typeof grid?.rows === "number" ? grid.rows : undefined;
    const style = `grid-column: span ${columns};${rows ? `grid-row: span ${rows};` : ""}`;
    return html`<div class="cell ${slot.hidden && !slot.editing ? "hidden" : ""} ${slot.editing ? "editing" : ""}" style=${style}>
        <button class="edit" title="Edit YAML" aria-label="Edit YAML" @click=${() => ((slot.editing = !slot.editing), this.requestUpdate())}>
          <ha-icon icon="mdi:code-braces"></ha-icon>
        </button>
        ${slot.error ? html`<div class="error">${slot.error}</div>` : slot.element}
      </div>
      ${slot.hidden && !slot.editing ? html`<div class="hidden-note">${String(parse(slot.yaml)?.type ?? "")}: hidden now (no alert, or popup closed). Hover here to edit.</div>` : nothing}
      ${slot.editing
        ? html`<div class="editor">
            <textarea spellcheck="false" .value=${slot.yaml} @change=${(e: Event) => this.onYaml(slot, (e.target as HTMLTextAreaElement).value)}></textarea>
            <div class="row">
              <button @click=${() => void navigator.clipboard?.writeText(slot.yaml).then(() => this.showToast("YAML copied"))}>Copy YAML</button>
              <span style="font-size:12px;color:var(--secondary-text-color)">Edit, then click outside the box to apply.</span>
            </div>
          </div>`
        : nothing}`;
  }

  private renderStates() {
    const hass = this.hass;
    const s = hass?.states[this.entity];
    return html`<section>
      <h2><ha-icon icon="mdi:database-edit-outline"></ha-icon>Entities</h2>
      <ha-card>
        <div class="states">
          <select @change=${(e: Event) => (this.entity = (e.target as HTMLSelectElement).value)}>
            ${Object.keys(hass?.states ?? {}).map((id) => html`<option value=${id} ?selected=${id === this.entity}>${id}</option>`)}
          </select>
          <label class="row">State <input .value=${s?.state ?? ""} @change=${(e: Event) => this.hassSource.setState(this.entity, (e.target as HTMLInputElement).value)} /></label>
          <textarea
            spellcheck="false"
            .value=${stringify(s?.attributes ?? {})}
            @change=${(e: Event) => {
              try {
                this.hassSource.setState(this.entity, s?.state ?? "", parse((e.target as HTMLTextAreaElement).value) ?? {});
              } catch (error) {
                this.showToast(String(error));
              }
            }}
          ></textarea>
          <span style="font-size:12px;color:var(--secondary-text-color)">Change a state or its attributes (YAML) and the cards follow. Try binary_sensor.glucose_high off and on.</span>
        </div>
      </ha-card>
    </section>`;
  }

  protected override render() {
    return html`<header>
        <h1>Tessera demo</h1>
        <div class="switch" role="group" aria-label="Theme">
          <button class=${this.themed ? "on" : ""} @click=${() => this.setTheme(true, this.dark)}>Tessera theme</button>
          <button class=${this.themed ? "" : "on"} @click=${() => this.setTheme(false, this.dark)}>HA default</button>
        </div>
        <div class="switch" role="group" aria-label="Mode">
          <button class=${this.dark ? "" : "on"} @click=${() => this.setTheme(this.themed, false)}>Light</button>
          <button class=${this.dark ? "on" : ""} @click=${() => this.setTheme(this.themed, true)}>Dark</button>
        </div>
        <a href="https://github.com/Gabelica/tessera">GitHub</a>
      </header>
      <main>
        ${SECTIONS.map(
          (section, i) => html`<section>
            <h2><ha-icon .icon=${section.icon}></ha-icon>${section.title}</h2>
            <div class="grid">${this.slots[i].map((slot) => this.renderCell(slot))}</div>
          </section>`,
        )}
        ${this.renderStates()}
      </main>
      ${this.toast ? html`<div class="toast" role="status">${this.toast}</div>` : nothing}`;
  }
}

customElements.define("tessera-demo", TesseraDemo);
