import { ReactiveControllerHost } from "lit";
import { TemplateController, isTemplate, liveTemplateCount } from "../src/shared/templates";
import { FakeConnection, fakeHass } from "./helpers/hass";

function host(): ReactiveControllerHost & { updates: number } {
  return {
    updates: 0,
    addController() {},
    removeController() {},
    requestUpdate() {
      this.updates++;
    },
    updateComplete: Promise.resolve(true),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("templates", () => {
  it("detects templates", () => {
    expect(isTemplate("{{ states('x') }}")).toBe(true);
    expect(isTemplate("{% if x %}a{% endif %}")).toBe(true);
    expect(isTemplate("Plain")).toBe(false);
  });

  it("returns plain text without subscribing", () => {
    const conn = new FakeConnection();
    const c = new TemplateController(host());
    c.setHass(fakeHass([], conn));
    expect(c.render("Lights")).toBe("Lights");
    expect(conn.subscriptions).toHaveLength(0);
  });

  it("subscribes once per template, shares it, re-renders hosts and releases it", async () => {
    const conn = new FakeConnection();
    const hass = fakeHass([], conn);
    const h1 = host();
    const h2 = host();
    const a = new TemplateController(h1);
    const b = new TemplateController(h2);
    a.setHass(hass);
    b.setHass(hass);
    const tpl = "{{ 1 + 1 }}";
    a.hostUpdate();
    expect(a.render(tpl)).toBe("");
    a.hostUpdated();
    b.hostUpdate();
    b.render(tpl);
    b.hostUpdated();
    await flush();
    expect(conn.subscriptions).toHaveLength(1);
    conn.push(tpl, 2);
    expect(a.render(tpl)).toBe("2");
    expect(h1.updates).toBe(1);
    expect(h2.updates).toBe(1);
    a.hostDisconnected();
    expect(conn.open()).toHaveLength(1);
    b.hostUpdate();
    b.hostUpdated();
    await flush();
    expect(conn.open()).toHaveLength(0);
    expect(liveTemplateCount()).toBe(0);
  });
});
