// The popup card `tessera-popup-card`: any cards in a sheet that opens on a URL hash or on HA conditions.
import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import { property, query, state } from "lit/decorators.js";
import { TesseraElement } from "../shared/base";
import { CHIP_PARTS, chipEntities, chipVisible, type ChipConfig } from "../shared/chip";
import { chipListSchema } from "../shared/chip-editor";
import { checkCondition, conditionEntities } from "../shared/conditions";
import { computeCssColor } from "../shared/colors";
import { computeHelper, computeLabel, configForm, styleSchema, stringsSchema, type ConfigForm, type Schema } from "../shared/editor";
import { fireEvent } from "../shared/actions";
import { partStyles, type PartDefinition } from "../shared/style";
import type { BaseCardConfig, Condition, HomeAssistant } from "../shared/types";

/** Config of `tessera-popup-card`. */
export interface PopupCardConfig extends BaseCardConfig {
  cards?: Record<string, unknown>[];
  hash?: string;
  title?: string;
  sub_buttons?: ChipConfig[];
  size?: "auto" | "small" | "medium" | "large" | "full";
  position?: "auto" | "bottom" | "center";
  auto_open?: Condition[];
  auto_open_mode?: "all" | "any";
  /** Minutes after a dismissal before the popup opens again while its conditions still hold. */
  reopen_after_dismiss?: number;
  close_on_backdrop?: boolean;
  show_close_button?: boolean;
  close_after_action?: boolean;
  backdrop_color?: string;
  backdrop_opacity?: number;
  backdrop_blur?: number;
}

/** A child card element as HA creates it. */
interface ChildCard extends HTMLElement {
  hass?: HomeAssistant;
  setConfig?(config: Record<string, unknown>): void;
}

interface CardHelpers {
  createCardElement(config: Record<string, unknown>): ChildCard;
}

declare global {
  interface Window {
    loadCardHelpers?: () => Promise<CardHelpers>;
  }
}

/** Style parts of the popup card. */
export const POPUP_PARTS: readonly PartDefinition[] = [
  {
    name: "card",
    selector: ".sheet",
    label: "Sheet",
    fallback: {
      background_color: "var(--ha-dialog-surface-background, var(--card-background-color, var(--primary-background-color)))",
      blur: "var(--ha-dialog-surface-backdrop-filter, none)",
      border_radius: "var(--ha-dialog-border-radius, var(--ha-border-radius-3xl, 24px))",
      box_shadow: "var(--dialog-box-shadow, 0 8px 32px rgba(0, 0, 0, 0.3))",
      color: "var(--primary-text-color)",
    },
  },
  { name: "header", selector: ".header", label: "Header", fallback: { color: "var(--ha-dialog-header-title-color, var(--primary-text-color))" } },
  { name: "title", selector: ".title", label: "Title", fallback: { font_size: "var(--ha-font-size-xl, 20px)", font_weight: "var(--ha-font-weight-medium, 500)" } },
  { name: "header_icon", selector: ".header > ha-icon", label: "Header icon", fallback: { color: "var(--state-icon-color, var(--primary-color))", icon_size: "24px" } },
  { name: "handle", selector: ".handle", label: "Drag handle", fallback: { background_color: "var(--ha-bottom-sheet-handle-color, var(--divider-color))" } },
  { name: "close", selector: ".close", label: "Close button", fallback: { color: "var(--secondary-text-color)" } },
  ...CHIP_PARTS,
];

const STRINGS = {
  close: "Close",
  placeholder: "Popup {hash}",
  card_count: "{count} cards",
  open: "Open",
};

/** Whether the auto-open conditions hold: all of them, or any with `auto_open_mode: any`. */
export function autoOpenMet(hass: HomeAssistant, config: PopupCardConfig): boolean {
  const list = config.auto_open ?? [];
  if (!list.length) return false;
  return config.auto_open_mode === "any" ? list.some((c) => checkCondition(hass, c)) : list.every((c) => checkCondition(hass, c));
}

/** The hash with its `#`, or undefined. */
export function normalizeHash(hash: string | undefined): string | undefined {
  if (!hash) return undefined;
  return hash.startsWith("#") ? hash : `#${hash}`;
}

/** Creates a child card: through HA's card helpers, or directly for custom cards when they are not loaded. */
async function createCard(config: Record<string, unknown>): Promise<ChildCard> {
  if (window.loadCardHelpers) {
    const helpers = await window.loadCardHelpers();
    return helpers.createCardElement(config);
  }
  const type = String(config.type ?? "");
  const tag = type.startsWith("custom:") ? type.slice(7) : `hui-${type}-card`;
  const el = document.createElement(tag) as ChildCard;
  el.setConfig?.(config);
  return el;
}

/**
 * A sheet over the dashboard that holds any cards. It opens when the URL hash matches `hash` (so any card opens
 * it with a `navigate` action), and by itself while `auto_open` conditions hold. On the dashboard it takes no
 * space; in edit mode it shows a placeholder with an Open button. Back, Escape, the close button, a tap on the
 * backdrop or a swipe down on a bottom sheet close it.
 */
export class TesseraPopupCard extends TesseraElement<PopupCardConfig> {
  protected static override readonly defaultStrings = STRINGS;

  /** Set by HA's `hui-card` while the dashboard is being edited. */
  @property({ type: Boolean }) editMode = false;
  @state() private open = false;
  @state() private cards: ChildCard[] = [];
  @state() private dragY = 0;
  @query("dialog") private dialog?: HTMLDialogElement;

  /** HA keeps a hidden card connected only when it asks to; the popup must keep watching hash and conditions. */
  connectedWhileHidden = true;

  private openedByHash = false;
  private pushedHash = false;
  private dismissedAt?: number;
  private wasMet = false;
  private reopenTimer?: ReturnType<typeof setTimeout>;
  private dragStart?: number;
  private buildId = 0;
  private readonly onLocation = () => this.checkHash();

  static override styles = [
    css`
      :host {
        display: block;
      }
      :host([hidden]) {
        display: none;
      }
      .placeholder {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 16px;
        border: 1px dashed var(--divider-color);
        border-radius: var(--ha-card-border-radius, 12px);
        color: var(--secondary-text-color);
      }
      .placeholder .grow {
        flex: 1;
        min-width: 0;
      }
      .placeholder strong {
        color: var(--primary-text-color);
      }
      button {
        font: inherit;
        color: inherit;
        background: none;
        border: none;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .placeholder button {
        padding: 6px 14px;
        border-radius: 999px;
        background: var(--secondary-background-color);
        color: var(--primary-text-color);
      }
      dialog {
        padding: 0;
        border: none;
        background: transparent;
        color: inherit;
        max-width: 100vw;
        max-height: 100dvh;
        overflow: visible;
      }
      dialog::backdrop {
        background: color-mix(in srgb, var(--tsr-backdrop-color, rgb(0, 0, 0)) var(--tsr-backdrop-opacity, 50%), transparent);
        backdrop-filter: var(--tsr-backdrop-blur, var(--ha-dialog-scrim-backdrop-filter, none));
        -webkit-backdrop-filter: var(--tsr-backdrop-blur, var(--ha-dialog-scrim-backdrop-filter, none));
      }
      .sheet {
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        width: var(--tsr-popup-width);
        max-width: 100vw;
        max-height: min(90dvh, var(--ha-dialog-max-height, 90dvh));
        overflow: hidden;
        transform: translateY(var(--tsr-drag, 0px));
      }
      .body {
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 0 16px 16px;
        display: flex;
        flex-direction: column;
        gap: var(--ha-section-grid-row-gap, 8px);
      }
      .header {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 16px 16px 12px;
        touch-action: none;
      }
      .title {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .buttons {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
        justify-content: flex-end;
      }
      .close {
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        flex: none;
      }
      .close:focus-visible {
        outline: 2px solid var(--primary-color);
      }
      .handle {
        display: none;
        width: 36px;
        height: 4px;
        border-radius: 2px;
        margin: 8px auto 0;
        flex: none;
      }
      .handle-area {
        display: none;
        touch-action: none;
        cursor: grab;
      }

      /* Centered dialog. */
      dialog.center {
        margin: auto;
      }
      /* Bottom sheet. */
      dialog.bottom {
        margin: auto auto 0;
        width: 100vw;
      }
      dialog.bottom .sheet {
        width: 100%;
        max-width: var(--ha-bottom-sheet-max-width, 100vw);
        margin: 0 auto;
        border-bottom-left-radius: 0;
        border-bottom-right-radius: 0;
        border-radius: var(--ha-bottom-sheet-border-radius, var(--ha-dialog-border-radius, 24px)) var(--ha-bottom-sheet-border-radius, var(--ha-dialog-border-radius, 24px)) 0 0;
        padding-bottom: env(safe-area-inset-bottom);
      }
      dialog.bottom .handle,
      dialog.bottom .handle-area {
        display: block;
      }
      dialog.full .sheet {
        width: 100vw;
        height: 100dvh;
        max-height: 100dvh;
        border-radius: 0;
      }
      dialog.full .handle-area {
        display: none;
      }
      dialog[open] .sheet {
        animation: rise var(--ha-animation-duration-normal, 250ms) ease-out;
      }
      .sheet.dragging {
        transition: none;
      }
      .sheet:not(.dragging) {
        transition: transform var(--ha-animation-duration-fast, 150ms) ease-out;
      }
      @keyframes rise {
        from {
          opacity: 0;
          transform: translateY(24px);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        dialog[open] .sheet,
        .sheet:not(.dragging) {
          animation: none;
          transition: none;
        }
      }
    `,
    partStyles("popup-card", POPUP_PARTS),
  ];

  /** The popup's own options; `cards:` is edited by HA's stack editor in `tessera-popup-card-editor`. */
  static popupSchema(): Schema[] {
    const select = (options: [string, string][]) => ({ select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } });
    return [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "hash", required: true, selector: { text: {} }, helper: "Open with a navigate action to this hash, e.g. #weather" },
          { name: "title", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } },
          { name: "size", selector: select([["auto", "Auto"], ["small", "Small"], ["medium", "Medium"], ["large", "Large"], ["full", "Full screen"]]) },
          { name: "position", selector: select([["auto", "Bottom on phones, centered on wide screens"], ["bottom", "Bottom sheet"], ["center", "Centered dialog"]]) },
        ],
      },
      chipListSchema("sub_buttons", "Header buttons"),
      {
        type: "expandable",
        name: "",
        flatten: true,
        title: "Open automatically",
        icon: "mdi:bell-ring-outline",
        schema: [
          { name: "auto_open", label: "Open while these conditions hold", selector: { condition: {} } },
          {
            type: "grid",
            name: "",
            schema: [
              { name: "auto_open_mode", label: "Conditions", selector: select([["all", "All must hold"], ["any", "Any one is enough"]]) },
              { name: "reopen_after_dismiss", label: "Reopen after closing (minutes)", selector: { number: { min: 0, max: 1440, mode: "box" } }, helper: "Empty: only after the conditions stop and start holding again" },
            ],
          },
        ],
      },
      {
        type: "expandable",
        name: "",
        flatten: true,
        title: "Closing",
        icon: "mdi:close-circle-outline",
        schema: [
          {
            type: "grid",
            name: "",
            schema: [
              { name: "close_on_backdrop", label: "Close on a tap outside", selector: { boolean: {} }, default: true },
              { name: "show_close_button", label: "Close button", selector: { boolean: {} }, default: true },
              { name: "close_after_action", label: "Close after a card's action", selector: { boolean: {} } },
            ],
          },
        ],
      },
      {
        type: "expandable",
        name: "",
        flatten: true,
        title: "Backdrop",
        icon: "mdi:circle-opacity",
        schema: [
          {
            type: "grid",
            name: "",
            schema: [
              { name: "backdrop_color", selector: { ui_color: {} } },
              { name: "backdrop_opacity", label: "Backdrop opacity (%)", selector: { number: { min: 0, max: 100, mode: "slider" } } },
              { name: "backdrop_blur", label: "Backdrop blur (px)", selector: { number: { min: 0, max: 40, mode: "slider" } } },
            ],
          },
        ],
      },
      styleSchema(POPUP_PARTS),
      stringsSchema(STRINGS),
    ].filter((s): s is Schema => s !== undefined);
  }

  /** The form HA would show without the custom editor; the custom editor uses the same schema. */
  static getConfigForm(): ConfigForm {
    return configForm([{ name: "cards", selector: { object: {} } }, ...TesseraPopupCard.popupSchema()]);
  }

  /** The editor: the popup's options, then HA's own stack editor for `cards:`. */
  static getConfigElement(): HTMLElement {
    return document.createElement("tessera-popup-card-editor");
  }

  static getStubConfig(): Partial<PopupCardConfig> {
    return { hash: "#popup", title: "Popup", cards: [{ type: "markdown", content: "Open me with a navigate action to `#popup`." }] };
  }

  protected override watchedEntities(): string[] {
    const c = this.config!;
    return [...conditionEntities(c.auto_open), ...(c.sub_buttons ?? []).flatMap(chipEntities)];
  }

  getCardSize(): number {
    return this.editMode ? 1 : 0;
  }

  getGridOptions() {
    return { columns: 12, rows: 1, min_rows: 1 };
  }

  override setConfig(config: PopupCardConfig): void {
    super.setConfig(config);
    void this.buildCards();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener("location-changed", this.onLocation);
    window.addEventListener("popstate", this.onLocation);
    window.addEventListener("hashchange", this.onLocation);
    this.applyHidden();
    // A page loaded with the popup's hash opens it.
    queueMicrotask(() => this.checkHash());
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener("location-changed", this.onLocation);
    window.removeEventListener("popstate", this.onLocation);
    window.removeEventListener("hashchange", this.onLocation);
    clearTimeout(this.reopenTimer);
    if (this.open) this.close(false);
  }

  /** Creates the child cards for the config; a newer config wins over a slower earlier build. */
  private async buildCards(): Promise<void> {
    const id = ++this.buildId;
    const configs = this.config?.cards ?? [];
    const built = await Promise.all(configs.map((c) => createCard(c)));
    if (id !== this.buildId) return;
    for (const card of built) if (this.hass) card.hass = this.hass;
    this.cards = built;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has("hass") && this.hass) for (const card of this.cards) card.hass = this.hass;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has("config")) this.applyBackdropVars();
    if (changed.has("editMode")) this.applyHidden();
    if (changed.has("hass") || changed.has("config")) this.checkAutoOpen();
    const d = this.dialog;
    if (d && this.open && !d.open) {
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    }
  }

  /** The backdrop options as variables `dialog::backdrop` reads. */
  private applyBackdropVars(): void {
    const c = this.config!;
    const set = (name: string, value: string | undefined) => (value === undefined ? this.style.removeProperty(name) : this.style.setProperty(name, value));
    set("--tsr-backdrop-color", c.backdrop_color ? computeCssColor(c.backdrop_color) : undefined);
    set("--tsr-backdrop-opacity", c.backdrop_opacity !== undefined ? `${c.backdrop_opacity}%` : undefined);
    set("--tsr-backdrop-blur", c.backdrop_blur !== undefined ? (c.backdrop_blur > 0 ? `blur(${c.backdrop_blur}px)` : "none") : undefined);
  }

  /** Takes no space on the dashboard while closed; HA's wrapper hides with it. Edit mode shows a placeholder. */
  private applyHidden(): void {
    const hidden = !this.editMode && !this.open;
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    fireEvent(this, "card-visibility-changed", { value: !hidden });
  }

  /** Opens or closes the popup to match the URL hash. */
  private checkHash(): void {
    const hash = normalizeHash(this.config?.hash);
    if (!hash || !this.isConnected) return;
    const matches = decodeURIComponent(location.hash) === decodeURIComponent(hash);
    if (matches && !this.open) {
      this.openedByHash = true;
      this.show();
    } else if (!matches && this.open && this.openedByHash) {
      this.openedByHash = false;
      this.close(false);
    }
  }

  /** Opens the popup while its conditions hold, unless the user closed it (see `reopen_after_dismiss`). */
  private checkAutoOpen(): void {
    if (!this.hass || !this.config || this.editMode) return;
    const met = autoOpenMet(this.hass, this.config);
    if (!met) {
      this.wasMet = false;
      this.dismissedAt = undefined;
      clearTimeout(this.reopenTimer);
      return;
    }
    const risen = !this.wasMet;
    this.wasMet = true;
    if (this.open) return;
    if (this.dismissedAt !== undefined) {
      const minutes = this.config.reopen_after_dismiss;
      if (!minutes || Date.now() - this.dismissedAt < minutes * 60_000) return;
      this.dismissedAt = undefined;
    } else if (!risen) return;
    this.openWithHash();
  }

  /** Opens the popup and puts its hash in the URL, so Back closes it. */
  openWithHash(): void {
    const hash = normalizeHash(this.config?.hash);
    if (hash && location.hash !== hash) {
      history.pushState(history.state, "", `${location.pathname}${location.search}${hash}`);
      this.pushedHash = true;
      this.openedByHash = true;
    }
    this.show();
  }

  /** Shows the sheet. */
  private show(): void {
    this.open = true;
    this.dragY = 0;
    this.applyHidden();
  }

  /**
   * Closes the sheet. A user close records the dismissal (auto-open then waits) and takes the hash out of the
   * URL: back in history when the popup put it there, else by replacing the entry.
   */
  close(byUser = true): void {
    if (!this.open) return;
    this.open = false;
    this.dialog?.close?.();
    this.applyHidden();
    if (byUser && this.wasMet) {
      this.dismissedAt = Date.now();
      const minutes = this.config?.reopen_after_dismiss;
      clearTimeout(this.reopenTimer);
      if (minutes) this.reopenTimer = setTimeout(() => this.checkAutoOpen(), minutes * 60_000 + 50);
    }
    const hash = normalizeHash(this.config?.hash);
    if (byUser && hash && location.hash === hash) {
      this.openedByHash = false;
      if (this.pushedHash) history.back();
      else {
        history.replaceState(history.state, "", `${location.pathname}${location.search}`);
        fireEvent(window, "location-changed", { replace: true });
      }
    }
    this.pushedHash = false;
  }

  /** Escape: closes through `close()` so the hash and dismissal are handled. */
  private onCancel(ev: Event): void {
    ev.preventDefault();
    this.close();
  }

  /** A tap on the backdrop (outside the sheet) closes, unless `close_on_backdrop: false`. */
  private onDialogClick(ev: MouseEvent): void {
    if (ev.target !== this.dialog || this.config?.close_on_backdrop === false) return;
    const sheet = this.renderRoot.querySelector(".sheet")?.getBoundingClientRect();
    if (!sheet || ev.clientX < sheet.left || ev.clientX > sheet.right || ev.clientY < sheet.top || ev.clientY > sheet.bottom) this.close();
  }

  /** A child card ran an action: close afterwards with `close_after_action`. */
  private onAction(): void {
    if (this.config?.close_after_action) setTimeout(() => this.close(), 0);
  }

  /** Starts a swipe on the handle or header of a bottom sheet. */
  private onDragStart(ev: PointerEvent): void {
    if (!this.dialog?.classList.contains("bottom") || (ev.target as HTMLElement).closest("button, tessera-chip")) return;
    this.dragStart = ev.clientY;
    (ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId);
  }

  /** Moves the sheet down with the finger. */
  private onDragMove(ev: PointerEvent): void {
    if (this.dragStart === undefined) return;
    this.dragY = Math.max(0, ev.clientY - this.dragStart);
  }

  /** Ends a swipe: past 80 px closes, otherwise the sheet springs back. */
  private onDragEnd(): void {
    if (this.dragStart === undefined) return;
    this.dragStart = undefined;
    if (this.dragY > 80) this.close();
    this.dragY = 0;
  }

  /** Where the sheet goes: `auto` is a bottom sheet on narrow screens. */
  private placement(): "bottom" | "center" {
    const p = this.config?.position ?? "auto";
    if (p !== "auto") return p;
    return typeof matchMedia === "function" && matchMedia("(max-width: 600px)").matches ? "bottom" : "center";
  }

  protected override render() {
    const c = this.config!;
    const hash = normalizeHash(c.hash) ?? "";
    const size = c.size ?? "auto";
    const widths: Record<string, string> = {
      auto: "var(--ha-dialog-width-md, 580px)",
      small: "var(--ha-dialog-width-sm, 400px)",
      medium: "var(--ha-dialog-width-md, 580px)",
      large: "var(--ha-dialog-width-lg, 900px)",
      full: "100vw",
    };
    const buttons = (c.sub_buttons ?? []).filter((b) => chipVisible(this.hass, b));
    const title = this.text(c.title);
    const placement = this.placement();

    const placeholder = this.editMode
      ? html`<div class="placeholder">
          <ha-icon icon=${c.icon ?? "mdi:card-multiple-outline"}></ha-icon>
          <div class="grow"><strong>${title || this.t("placeholder", { hash })}</strong> · ${hash} · ${this.t("card_count", { count: c.cards?.length ?? 0 })}</div>
          <button @click=${() => this.show()}>${this.t("open")}</button>
        </div>`
      : nothing;

    if (!this.open) return html`${this.renderUserStyles()}${placeholder}`;

    return html`${this.renderUserStyles()}${placeholder}
      <dialog
        class="${placement} ${size === "full" ? "full" : ""}"
        aria-label=${title || hash}
        @cancel=${this.onCancel}
        @close=${() => this.open && this.close()}
        @click=${this.onDialogClick}
        @hass-action=${this.onAction}
      >
        <div class="sheet ${this.dragStart !== undefined ? "dragging" : ""}" style="--tsr-popup-width:${widths[size] ?? widths.auto};--tsr-drag:${this.dragY}px">
          <div
            class="handle-area"
            @pointerdown=${this.onDragStart}
            @pointermove=${this.onDragMove}
            @pointerup=${this.onDragEnd}
            @pointercancel=${this.onDragEnd}
          >
            <div class="handle"></div>
          </div>
          <div class="header" @pointerdown=${this.onDragStart} @pointermove=${this.onDragMove} @pointerup=${this.onDragEnd} @pointercancel=${this.onDragEnd}>
            ${c.icon ? html`<ha-icon icon=${c.icon}></ha-icon>` : nothing}
            <span class="title">${title}</span>
            ${buttons.length
              ? html`<div class="buttons">${buttons.map((b) => html`<tessera-chip .hass=${this.hass} .chip=${b}></tessera-chip>`)}</div>`
              : nothing}
            ${c.show_close_button !== false
              ? html`<button class="close" aria-label=${this.t("close")} @click=${() => this.close()}><ha-icon icon="mdi:close"></ha-icon></button>`
              : nothing}
          </div>
          <div class="body">${this.cards}</div>
        </div>
      </dialog>`;
  }
}

/** A loose type for HA's internal stack card editor. */
interface StackEditor extends HTMLElement {
  hass?: HomeAssistant;
  lovelace?: unknown;
  setConfig(config: Record<string, unknown>): void;
}

/**
 * The popup's visual editor: its own options in HA's `ha-form`, then HA's stack card editor (card picker, a tab
 * per card, each card's own editor) for `cards:`. The stack editor is internal to HA; when it cannot be loaded,
 * `cards:` is edited as YAML in the same form.
 */
export class TesseraPopupCardEditor extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;
  @property({ attribute: false }) lovelace?: unknown;
  @state() private config?: PopupCardConfig;
  @state() private stack?: StackEditor | null;

  static override styles = css`
    .cards {
      margin-top: 24px;
    }
    h3 {
      font-size: var(--ha-font-size-m, 14px);
      font-weight: var(--ha-font-weight-medium, 500);
      margin: 0 0 8px;
    }
  `;

  /** Called by HA with the card's config. */
  setConfig(config: PopupCardConfig): void {
    this.config = config;
    if (this.stack) this.stack.setConfig({ type: "vertical-stack", cards: config.cards ?? [] });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.stack === undefined) void this.loadStackEditor();
  }

  /** Gets HA's stack editor through the vertical stack card, loading that card first if needed. */
  private async loadStackEditor(): Promise<void> {
    try {
      if (!customElements.get("hui-vertical-stack-card") && window.loadCardHelpers) {
        (await window.loadCardHelpers()).createCardElement({ type: "vertical-stack", cards: [] });
        await customElements.whenDefined("hui-vertical-stack-card");
      }
      const stackCard = customElements.get("hui-vertical-stack-card") as unknown as { getConfigElement?: () => Promise<StackEditor> } | undefined;
      const editor = await stackCard?.getConfigElement?.();
      if (!editor) throw new Error("no stack editor");
      editor.setConfig({ type: "vertical-stack", cards: this.config?.cards ?? [] });
      editor.addEventListener("config-changed", (ev) => this.cardsChanged(ev as CustomEvent));
      this.stack = editor;
    } catch {
      this.stack = null;
    }
  }

  /** The stack editor changed `cards:`. */
  private cardsChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    const cards = (ev.detail?.config?.cards ?? []) as Record<string, unknown>[];
    this.emit({ ...this.config!, cards });
  }

  /** The form changed the popup's own options. */
  private formChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    this.emit({ ...this.config, ...ev.detail.value } as PopupCardConfig);
  }

  /** Sends the new config to HA. */
  private emit(config: PopupCardConfig): void {
    this.config = config;
    fireEvent(this, "config-changed", { config });
  }

  protected override render() {
    if (!this.config) return nothing;
    if (this.stack) {
      this.stack.hass = this.hass;
      this.stack.lovelace = this.lovelace;
    }
    const schema = this.stack === null ? TesseraPopupCard.getConfigForm().schema : TesseraPopupCard.popupSchema();
    return html`<ha-form
        .hass=${this.hass}
        .data=${this.config}
        .schema=${schema}
        .computeLabel=${computeLabel}
        .computeHelper=${computeHelper}
        @value-changed=${this.formChanged}
      ></ha-form>
      ${this.stack ? html`<div class="cards"><h3>Cards</h3>${this.stack}</div>` : nothing}`;
  }
}
