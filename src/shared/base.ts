// The base element `TesseraElement` every card and badge extends.
import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import { hasAction, runAction, type ActionKind, type ActionSet } from "./actions";
import { hostStyleVars } from "./style";
import { localize } from "./strings";
import { TemplateController } from "./templates";
import type { BaseCardConfig, HassEntity, HomeAssistant } from "./types";

/**
 * Base of every Tessera card and badge: keeps `hass` and the config, re-renders only when a watched entity
 * changed, renders templates, applies the `style:` config as host variables, adds the `styles` CSS, and runs
 * actions for the card and its icon.
 */
export abstract class TesseraElement<C extends BaseCardConfig = BaseCardConfig> extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;
  @state() protected config?: C;

  /** Renders HA templates in text options and `styles`. */
  protected readonly templates = new TemplateController(this);

  /** The library's English strings for this card; users override them with `strings:`. */
  protected static readonly defaultStrings: Record<string, string> = {};

  /** Stores the config. HA calls this when the card is created and on every config change. */
  setConfig(config: C): void {
    if (!config || typeof config !== "object") throw new Error("Invalid configuration");
    this.config = this.normalizeConfig({ ...config });
  }

  /** Fills in defaults and maps old option names. Cards override it. */
  protected normalizeConfig(config: C): C {
    return config;
  }

  /** Entity IDs whose changes re-render the card. Defaults to `entity`. */
  protected watchedEntities(): string[] {
    return this.config?.entity ? [this.config.entity] : [];
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    if (!this.config) return false;
    if (changed.size === 1 && changed.has("hass")) {
      const old = changed.get("hass") as HomeAssistant | undefined;
      if (!old || !this.hass) return true;
      if (old.locale !== this.hass.locale || old.themes !== this.hass.themes) return true;
      // HA replaces its formatters once translations and the entity registry have loaded; text made with the
      // early ones lacks units and translations.
      if (old.formatEntityState !== this.hass.formatEntityState || old.formatEntityAttributeValue !== this.hass.formatEntityAttributeValue) return true;
      return this.watchedEntities().some((id) => old.states[id] !== this.hass!.states[id]);
    }
    return true;
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has("hass")) this.templates.setHass(this.hass);
  }

  protected override updated(changed: PropertyValues): void {
    if (changed.has("config")) {
      const previous = (changed.get("config") as C | undefined)?.style;
      for (const name of Object.keys(hostStyleVars(previous))) this.style.removeProperty(name);
      for (const [name, value] of Object.entries(hostStyleVars(this.config?.style))) this.style.setProperty(name, value);
    }
  }

  /** The state object of an entity, or undefined when HA does not know it. */
  protected stateObj(entityId = this.config?.entity): HassEntity | undefined {
    return entityId ? this.hass?.states[entityId] : undefined;
  }

  /** Text for a config value that may be a template. */
  protected text(value: string | undefined): string {
    return this.templates.render(value);
  }

  /** One of the library's own strings, after the card's `strings:` overrides. */
  protected t(key: string, values?: Record<string, string | number>): string {
    const defaults = (this.constructor as typeof TesseraElement).defaultStrings;
    return localize(defaults, this.config?.strings, key, values);
  }

  /** The user's `styles` CSS, rendered (templates allowed) into the shadow root. */
  protected renderUserStyles(): TemplateResult | typeof nothing {
    const css = this.text(this.config?.styles);
    return css ? html`<style>${css}</style>` : nothing;
  }

  /** The card's own actions with its entity. */
  protected cardActions(): ActionSet {
    const c = this.config!;
    return { entity: c.entity, tap_action: c.tap_action, hold_action: c.hold_action, double_tap_action: c.double_tap_action };
  }

  /** The icon's actions; an icon without its own actions does what the card does. */
  protected iconActions(): ActionSet {
    const c = this.config!;
    const own = c.icon_tap_action || c.icon_hold_action || c.icon_double_tap_action;
    if (!own) return this.cardActions();
    return { entity: c.entity, tap_action: c.icon_tap_action, hold_action: c.icon_hold_action, double_tap_action: c.icon_double_tap_action };
  }

  /** Whether the icon has actions of its own (then it handles its own gestures). */
  protected iconHasOwnActions(): boolean {
    const c = this.config!;
    return !!(c.icon_tap_action || c.icon_hold_action || c.icon_double_tap_action);
  }

  /** Runs a card or icon action. */
  protected act(set: ActionSet, kind: ActionKind): void {
    if (!this.hass) return;
    void runAction(this, this.hass, set, kind, { haptics: this.config?.haptics, renderMessage: (m) => this.text(m) });
  }

  /** Whether a set has a double tap action (the gesture handler waits for a second tap only then). */
  protected static hasDoubleTap(set: ActionSet): boolean {
    return hasAction(set.double_tap_action);
  }
}
