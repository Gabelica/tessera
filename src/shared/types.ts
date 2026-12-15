/** The subset of Home Assistant's frontend types that Tessera uses. HA ships no public type package. */

/** One entity's state as HA sends it to the frontend. */
export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, any>;
  last_changed: string;
  last_updated: string;
  context?: { id: string; user_id?: string | null };
}

/** Message subscription on HA's websocket connection. */
export interface HassConnection {
  subscribeMessage<T>(callback: (message: T) => void, message: Record<string, unknown>): Promise<() => Promise<void>>;
}

/** The `hass` object HA passes to every card. */
export interface HomeAssistant {
  states: Record<string, HassEntity>;
  connection: HassConnection;
  language: string;
  locale: { language: string; number_format?: string; time_format?: string };
  user?: { id: string; name: string; is_admin: boolean };
  themes?: { darkMode?: boolean };
  config?: { unit_system?: { temperature?: string } };
  /** Sends one websocket command and resolves with its result (history, statistics). */
  callWS<T>(message: Record<string, unknown>): Promise<T>;
  callService(domain: string, service: string, data?: Record<string, unknown>, target?: Record<string, unknown>): Promise<unknown>;
  formatEntityState?(entity: HassEntity, state?: string): string;
  formatEntityAttributeValue?(entity: HassEntity, attribute: string, value?: unknown): string;
  formatEntityAttributeName?(entity: HassEntity, attribute: string): string;
}

/** HA's standard action object, as used by `tap_action`, `hold_action` and `double_tap_action`. */
export interface ActionConfig {
  action: "none" | "more-info" | "toggle" | "navigate" | "url" | "perform-action" | "call-service" | "assist" | "fire-dom-event";
  entity?: string;
  navigation_path?: string;
  navigation_replace?: boolean;
  url_path?: string;
  perform_action?: string;
  service?: string;
  data?: Record<string, unknown>;
  service_data?: Record<string, unknown>;
  target?: Record<string, unknown>;
  confirmation?: boolean | { text?: string; exemptions?: { user: string }[] };
  /** Tessera addition: text shown in HA's snackbar after the action ran. Templates allowed. */
  message?: string;
  [key: string]: unknown;
}

/** HA card visibility condition (the `conditions` used by `visibility:` and Tessera's `auto_open`, `color_conditions`). */
export type Condition =
  | { condition: "state"; entity: string; state?: string | string[]; state_not?: string | string[] }
  | { condition: "numeric_state"; entity: string; above?: number; below?: number }
  | { condition: "screen"; media_query: string }
  | { condition: "user"; users: string[] }
  | { condition: "and"; conditions: Condition[] }
  | { condition: "or"; conditions: Condition[] }
  | { condition: "not"; conditions: Condition[] };

/** One style part's options under a card's `style:` block. Numbers are px, opacity is 0 to 100. */
export interface PartStyle {
  background_color?: string;
  background_opacity?: number;
  blur?: number;
  border_radius?: number;
  border_color?: string;
  border_width?: number;
  box_shadow?: string;
  color?: string;
  icon_size?: number;
  font_size?: number;
  font_weight?: number | string;
}

/** Options every Tessera card accepts. */
export interface BaseCardConfig {
  type: string;
  entity?: string;
  name?: string;
  icon?: string;
  show_name?: boolean;
  show_icon?: boolean;
  show_state?: boolean;
  show_entity_picture?: boolean;
  state_content?: string | string[];
  color?: string;
  tap_action?: ActionConfig;
  hold_action?: ActionConfig;
  double_tap_action?: ActionConfig;
  icon_tap_action?: ActionConfig;
  icon_hold_action?: ActionConfig;
  icon_double_tap_action?: ActionConfig;
  haptics?: boolean;
  style?: Record<string, PartStyle>;
  styles?: string;
  strings?: Record<string, string>;
  grid_options?: Record<string, unknown>;
  visibility?: Condition[];
}
