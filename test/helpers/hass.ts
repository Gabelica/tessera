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
export function fakeHass(entities: HassEntity[] = [], connection = new FakeConnection()): HomeAssistant & { calls: any[] } {
  const calls: any[] = [];
  return {
    states: Object.fromEntries(entities.map((e) => [e.entity_id, e])),
    connection,
    language: "en",
    locale: { language: "en" },
    user: { id: "u1", name: "Test", is_admin: false },
    calls,
    async callService(domain, service, data, target) {
      calls.push({ domain, service, data, target });
    },
    formatEntityState: (e, s) => s ?? e.state,
  };
}
