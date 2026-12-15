// HA template rendering through shared `render_template` subscriptions.
import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { HassConnection, HomeAssistant } from "./types";

/** Whether a string contains an HA (Jinja) template. Only those are sent to HA for rendering. */
export function isTemplate(value: unknown): value is string {
  return typeof value === "string" && (value.includes("{{") || value.includes("{%"));
}

interface RenderResult {
  result: unknown;
}

/** One live `render_template` subscription, shared by every card that renders the same template. */
interface SharedTemplate {
  value: string | undefined;
  listeners: Set<() => void>;
  unsubscribe?: Promise<() => Promise<void>>;
}

const shared = new Map<string, SharedTemplate>();

function key(connection: HassConnection, template: string, user: string | undefined): string {
  return `${connectionId(connection)}|${user ?? ""}|${template}`;
}

const connectionIds = new WeakMap<HassConnection, number>();
let nextConnectionId = 1;
function connectionId(connection: HassConnection): number {
  let id = connectionIds.get(connection);
  if (id === undefined) {
    id = nextConnectionId++;
    connectionIds.set(connection, id);
  }
  return id;
}

function acquire(hass: HomeAssistant, template: string, listener: () => void): string {
  const k = key(hass.connection, template, hass.user?.name);
  let entry = shared.get(k);
  if (!entry) {
    const created: SharedTemplate = { value: undefined, listeners: new Set() };
    entry = created;
    shared.set(k, created);
    created.unsubscribe = hass.connection
      .subscribeMessage<RenderResult>(
        (message) => {
          created.value = message.result === undefined || message.result === null ? "" : String(message.result);
          created.listeners.forEach((l) => l());
        },
        { type: "render_template", template, variables: { user: hass.user?.name ?? "" }, strict: false },
      )
      .catch((error) => {
        console.warn("Tessera: template failed", template, error);
        return async () => undefined;
      });
  }
  entry.listeners.add(listener);
  return k;
}

function release(k: string, listener: () => void): void {
  const entry = shared.get(k);
  if (!entry) return;
  entry.listeners.delete(listener);
  if (entry.listeners.size === 0) {
    shared.delete(k);
    entry.unsubscribe?.then((unsub) => unsub()).catch(() => undefined);
  }
}

/**
 * Renders HA templates for one card. `render(text)` returns plain text unchanged; a template returns its last
 * rendered value (empty until HA answers) and keeps a subscription that re-renders the card on every change.
 * Subscriptions end when the card leaves the page or stops asking for that template.
 */
export class TemplateController implements ReactiveController {
  private hass?: HomeAssistant;
  private active = new Map<string, string>();
  private used = new Set<string>();
  private readonly listener = () => this.host.requestUpdate();

  constructor(private readonly host: ReactiveControllerHost) {
    host.addController(this);
  }

  /** Gives the controller the current `hass`; a new connection restarts every subscription. */
  setHass(hass: HomeAssistant | undefined): void {
    if (this.hass?.connection !== hass?.connection) this.releaseAll();
    this.hass = hass;
  }

  /** The text to show for `value`: itself when it is no template, else its rendered result. */
  render(value: string | undefined): string {
    if (value === undefined) return "";
    if (!isTemplate(value)) return value;
    this.used.add(value);
    if (!this.hass) return "";
    let k = this.active.get(value);
    if (!k) {
      k = acquire(this.hass, value, this.listener);
      this.active.set(value, k);
    }
    return shared.get(k)?.value ?? "";
  }

  hostUpdate(): void {
    this.used.clear();
  }

  hostUpdated(): void {
    for (const [template, k] of this.active) {
      if (!this.used.has(template)) {
        release(k, this.listener);
        this.active.delete(template);
      }
    }
  }

  hostDisconnected(): void {
    this.releaseAll();
  }

  /** Ends every subscription this card holds. */
  private releaseAll(): void {
    for (const k of this.active.values()) release(k, this.listener);
    this.active.clear();
  }
}

/** Number of live shared subscriptions. For tests. */
export function liveTemplateCount(): number {
  return shared.size;
}
