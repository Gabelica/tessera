// The `gestures()` Lit directive that attaches a GestureHandler to an element in a template.
import { nothing } from "lit";
import { Directive, directive, type ElementPart, type PartInfo, PartType } from "lit/directive.js";
import { GestureHandler, type ActionKind } from "./actions";

/** What the `gestures()` directive needs: what to run, and whether to wait for a double tap. */
export interface GestureOptions {
  onAction: (kind: ActionKind) => void;
  hasDoubleTap: () => boolean;
  /** Stop the events here, for an icon with its own actions inside a card with actions. */
  isolate?: boolean;
}

const attached = new WeakMap<Element, { options: GestureOptions }>();

class GestureDirective extends Directive {
  constructor(info: PartInfo) {
    super(info);
    if (info.type !== PartType.ELEMENT) throw new Error("gestures() must be used on an element");
  }

  render(_options: GestureOptions) {
    return nothing;
  }

  override update(part: ElementPart, [options]: [GestureOptions]) {
    const el = part.element as HTMLElement;
    const existing = attached.get(el);
    if (existing) {
      existing.options = options;
      return nothing;
    }
    const state = { options };
    attached.set(el, state);
    new GestureHandler(el, (kind) => state.options.onAction(kind), () => state.options.hasDoubleTap(), options.isolate);
    return nothing;
  }
}

/** Gives an element in a card's template tap, hold and double tap handling: `<div ${gestures({...})}>`. */
export const gestures = directive(GestureDirective);
