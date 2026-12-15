// A fake `hass` and websocket connection for tests.
import type { HassConnection, HassEntity, HomeAssistant } from "../../src/shared/types";

/** A fake websocket connection that records template subscriptions and lets tests push results. */
export class FakeConnection implements HassConnection {
  subscriptions: { message: Record<string, unknown>; callback: (m: any) => void; closed: boolean }[] = [];

  /** Records a subscription; the returned function closes it. */
  async subscribeMessage<T>(callback: (message: T) => void, message: Record<string, unknown>) {
    const sub = { message, callback: callback as (m: any) => void, closed: false };
    this.subscriptions.push(sub);
    return async () => {
      sub.closed = true;
    };
  }

  /** Sends a rendered result to every open subscription of `template`. */
  push(template: string, result: unknown) {
    for (const s of this.subscriptions) if (!s.closed && s.message.template === template) s.callback({ result });
  }

  /** Subscriptions not closed yet. */
  open() {
    return this.subscriptions.filter((s) => !s.closed);
  }
}

/** An entity state for tests. */
export function entity(entity_id: string, state: string, attributes: Record<string, any> = {}): HassEntity {
  const now = new Date().toISOString();
  return { entity_id, state, attributes, last_changed: now, last_updated: now };
}

/** A minimal `hass` with the given entities. */
export function fakeHass(
  entities: HassEntity[] = [],
  connection = new FakeConnection(),
): HomeAssistant & { calls: any[]; ws: Record<string, unknown>[]; wsReply: (message: Record<string, unknown>) => unknown } {
  const calls: any[] = [];
  const ws: Record<string, unknown>[] = [];
  const hass = {
    states: Object.fromEntries(entities.map((e) => [e.entity_id, e])),
    connection,
    language: "en",
    locale: { language: "en" },
    user: { id: "u1", name: "Test", is_admin: false },
    calls,
    async callService(domain: string, service: string, data?: Record<string, unknown>, target?: Record<string, unknown>) {
      calls.push({ domain, service, data, target });
    },
    ws,
    /** What `callWS` answers; tests replace it. */
    wsReply: (_message: Record<string, unknown>): unknown => ({}),
    async callWS<T>(message: Record<string, unknown>): Promise<T> {
      ws.push(message);
      return hass.wsReply(message) as T;
    },
    formatEntityState: (e: HassEntity, s?: string) => s ?? e.state,
  };
  return hass;
}
