// Actions: tap, hold and double tap recognition, and running HA actions with snackbar messages.
import type { ActionConfig, HomeAssistant } from "./types";

/** The three gestures every card and icon supports. */
export type ActionKind = "tap" | "hold" | "double_tap";

/** How long a press must last to count as hold. */
export const HOLD_MS = 500;
/** How long a tap waits for a second tap (only when a double tap action exists). */
export const DOUBLE_TAP_MS = 250;
const MOVE_TOLERANCE_PX = 10;

/** Sends an event the way HA's frontend expects it (bubbling, crossing shadow roots). */
export function fireEvent(node: EventTarget, type: string, detail?: unknown): void {
  node.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
}

/** Whether an action does something. */
export function hasAction(config: ActionConfig | undefined): boolean {
  return !!config && config.action !== "none";
}

/** The actions a card or icon would run, plus the entity they apply to. */
export interface ActionSet {
  entity?: string;
  tap_action?: ActionConfig;
  hold_action?: ActionConfig;
  double_tap_action?: ActionConfig;
}

/**
 * Runs one action. The action goes to HA through `hass-action`, so HA handles more-info, navigation,
 * confirmations and so on exactly as for its own cards. A `message:` is shown in HA's snackbar afterwards; when
 * the action has a confirmation, HA does not report whether it was confirmed, so the message is skipped then.
 * For `perform-action` with a message and no confirmation, Tessera calls the action itself so the message only
 * appears after HA accepted it.
 */
export async function runAction(
  node: HTMLElement,
  hass: HomeAssistant,
  set: ActionSet,
  kind: ActionKind,
  options: { haptics?: boolean; renderMessage?: (text: string) => string } = {},
): Promise<void> {
  const action = set[`${kind}_action`];
  if (!hasAction(action)) return;
  if (options.haptics !== false) fireEvent(window, "haptic", kind === "hold" ? "medium" : "light");
  const message = action!.message;
  const confirm = !!action!.confirmation;
  const isPerform = action!.action === "perform-action" || action!.action === "call-service";
  if (message && !confirm && isPerform) {
    const service = (action!.perform_action ?? action!.service ?? "") as string;
    const [domain, name] = service.split(".", 2);
    try {
      await hass.callService(domain, name, action!.data ?? action!.service_data ?? {}, action!.target);
      notify(node, options.renderMessage ? options.renderMessage(message) : message);
    } catch (error) {
      notify(node, String((error as Error)?.message ?? error));
    }
    return;
  }
  fireEvent(node, "hass-action", { config: set, action: kind });
  if (message && !confirm) notify(node, options.renderMessage ? options.renderMessage(message) : message);
}

/** Shows a short message in HA's snackbar. */
export function notify(node: HTMLElement, message: string): void {
  if (message) fireEvent(node, "hass-notification", { message });
}

/**
 * Turns pointer and keyboard input on one element into tap, hold and double tap. A tap waits for a possible
 * second tap only when the element has a double tap action, so single taps stay instant otherwise.
 */
export class GestureHandler {
  private holdTimer?: ReturnType<typeof setTimeout>;
  private tapTimer?: ReturnType<typeof setTimeout>;
  private held = false;
  private start?: { x: number; y: number };
  private pending = false;

  constructor(
    private readonly element: HTMLElement,
    private readonly onAction: (kind: ActionKind) => void,
    private readonly hasDoubleTap: () => boolean,
    /** Keep events from reaching a parent with its own gestures (an icon inside a card). */
    private readonly isolate = false,
  ) {
    element.addEventListener("pointerdown", this.down);
    element.addEventListener("pointerup", this.up);
    element.addEventListener("pointercancel", this.cancel);
    element.addEventListener("pointerleave", this.cancel);
    element.addEventListener("pointermove", this.move);
    element.addEventListener("keydown", this.key);
    element.addEventListener("contextmenu", this.contextMenu);
  }

  /** Removes every listener and pending timer. */
  detach(): void {
    this.element.removeEventListener("pointerdown", this.down);
    this.element.removeEventListener("pointerup", this.up);
    this.element.removeEventListener("pointercancel", this.cancel);
    this.element.removeEventListener("pointerleave", this.cancel);
    this.element.removeEventListener("pointermove", this.move);
    this.element.removeEventListener("keydown", this.key);
    this.element.removeEventListener("contextmenu", this.contextMenu);
    clearTimeout(this.holdTimer);
    clearTimeout(this.tapTimer);
  }

  private readonly down = (e: PointerEvent) => {
    if (this.isolate) e.stopPropagation();
    if (e.button !== 0) return;
    this.held = false;
    this.start = { x: e.clientX, y: e.clientY };
    clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => {
      this.held = true;
      this.start = undefined;
      this.onAction("hold");
    }, HOLD_MS);
  };

  private readonly move = (e: PointerEvent) => {
    if (!this.start) return;
    if (Math.hypot(e.clientX - this.start.x, e.clientY - this.start.y) > MOVE_TOLERANCE_PX) this.cancel();
  };

  private readonly cancel = () => {
    clearTimeout(this.holdTimer);
    this.start = undefined;
  };

  private readonly up = (e: PointerEvent) => {
    if (this.isolate) e.stopPropagation();
    clearTimeout(this.holdTimer);
    if (this.held || !this.start) {
      this.held = false;
      return;
    }
    this.start = undefined;
    this.tap();
  };

  private readonly key = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (this.isolate) e.stopPropagation();
    this.onAction("tap");
  };

  private readonly contextMenu = (e: Event) => {
    if (this.held) e.preventDefault();
  };

  /** Reports a tap now, or after the double tap wait, or a double tap when this is the second one. */
  private tap(): void {
    if (!this.hasDoubleTap()) {
      this.onAction("tap");
      return;
    }
    if (this.pending) {
      clearTimeout(this.tapTimer);
      this.pending = false;
      this.onAction("double_tap");
      return;
    }
    this.pending = true;
    this.tapTimer = setTimeout(() => {
      this.pending = false;
      this.onAction("tap");
    }, DOUBLE_TAP_MS);
  }
}
