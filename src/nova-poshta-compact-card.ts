import { LitElement, html, nothing, type CSSResultGroup, type PropertyValues, type TemplateResult } from "lit";
import { property, query, state } from "lit/decorators.js";
import { briefFor, briefLabel, type Brief } from "./brief";
import { BriefScene } from "./brief-scene";
import { checkConfig } from "./card-config";
import { BRIEF_GRID } from "./card-layout";
import { compactCardStyles } from "./compact-card-styles";
import { NOVA_POSHTA_CARD_EDITOR_TAG, NOVA_POSHTA_CARD_TAG, type NovaPoshtaCard } from "./nova-poshta-card";
import { collectParcels, sourcesChanged } from "./parcels";
import { isBackdropClick } from "./popup";
import { text } from "./strings";
import type { HomeAssistant, NovaPoshtaCardConfig } from "./types";

export const NOVA_POSHTA_COMPACT_CARD_TAG = "nova-poshta-compact-card";

/**
 * The parcels of the connected Nova Poshta accounts on a small card: the one
 * the tracker would list first, and how many there are. A tap opens the
 * tracker itself (the `nova-poshta-card` element, with its tabs and doors) in
 * a popup over the dashboard.
 *
 * The card is one Rive scene on one canvas (src/brief-scene.ts); what it says
 * is worked out in src/brief.ts. The popup's tracker is made when the popup
 * opens and removed when it closes, so an idle dashboard runs one small canvas.
 */
export class NovaPoshtaCompactCard extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;

  @state() private config?: NovaPoshtaCardConfig;
  /** The corner radius of the card's inside, in pixels: the scene is drawn with it. */
  @state() private radius = 12;
  @state() private loadError?: string;

  @query("canvas") private canvas?: HTMLCanvasElement;
  @query("dialog") private dialog?: HTMLDialogElement;
  @query(".tracker") private trackerSlot?: HTMLElement;

  private scene?: BriefScene;
  private resizeObserver?: ResizeObserver;
  /** The tracker in the popup, while the popup is open. */
  private tracker?: NovaPoshtaCard;
  /** What the pointer went down on in the popup: a click is its release, wherever that lands. */
  private pressed: EventTarget | null = null;

  // ---- Home Assistant card API ---------------------------------------------

  static async getConfigElement(): Promise<HTMLElement> {
    await import("./nova-poshta-card-editor");
    return document.createElement(NOVA_POSHTA_CARD_EDITOR_TAG);
  }

  /** No entity: the card shows every connected account. */
  static getStubConfig(): Omit<NovaPoshtaCardConfig, "type"> {
    return {};
  }

  setConfig(config: NovaPoshtaCardConfig): void {
    this.config = checkConfig(config);
  }

  getCardSize(): number {
    return 1;
  }

  getGridOptions(): Record<string, number> {
    return { ...BRIEF_GRID };
  }

  // ---- Data ----------------------------------------------------------------

  private brief(): Brief {
    return briefFor(collectParcels(this.hass, this.config?.entity), this.hass);
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    if (changed.size === 1 && changed.has("hass")) {
      // The popup's tracker decides for itself what in `hass` matters to it.
      if (this.tracker) this.tracker.hass = this.hass;
      // hass changes on every state change in the house: only ours matter.
      const prev = changed.get("hass") as HomeAssistant | undefined;
      if (!prev || prev.themes !== this.hass?.themes || prev.language !== this.hass?.language) return true;
      return sourcesChanged(prev, this.hass, this.config?.entity);
    }
    return true;
  }

  // ---- The scene ------------------------------------------------------------

  override connectedCallback(): void {
    super.connectedCallback();
    // HA detaches and reattaches cards when switching views; rebuild if needed.
    if (this.hasUpdated && !this.scene) this.createScene();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.closePopup();
    this.destroyScene();
  }

  private createScene(): void {
    this.destroyScene();
    const canvas = this.canvas;
    if (!canvas || !this.isConnected) return;
    this.loadError = undefined;
    const scene: BriefScene = new BriefScene(canvas, {
      onReady: () => this.scene === scene && this.requestUpdate(),
      onError: (message) => {
        if (this.scene === scene) this.loadError = message;
      },
    });
    this.scene = scene;
    this.resizeObserver = new ResizeObserver(() => this.scene?.resize());
    this.resizeObserver.observe(canvas);
  }

  private destroyScene(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.scene?.destroy();
    this.scene = undefined;
  }

  protected override updated(): void {
    if (!this.config) return;
    if (!this.scene) this.createScene();
    this.measureRadius();
    this.scene?.update(this.brief(), this.radius);
    if (this.tracker) this.tracker.hass = this.hass;
  }

  /** The theme decides the card's radius and border; the scene follows. */
  private measureRadius(): void {
    const card = this.renderRoot.querySelector("ha-card");
    if (!card) return;
    const style = getComputedStyle(card);
    const outer = parseFloat(style.borderTopLeftRadius);
    if (!Number.isFinite(outer)) return;
    const radius = Math.max(0, outer - (parseFloat(style.borderTopWidth) || 0));
    if (radius !== this.radius) this.radius = radius;
  }

  // ---- The popup ------------------------------------------------------------

  /** Opens the tracker over the dashboard, on the tab of the parcel the card shows. */
  private openPopup(): void {
    const dialog = this.dialog;
    const slot = this.trackerSlot;
    const brief = this.brief();
    if (!dialog || !slot || !this.config || !brief.opens || dialog.open) return;
    const tracker = document.createElement(NOVA_POSHTA_CARD_TAG) as NovaPoshtaCard;
    tracker.startTab = brief.tab;
    tracker.setConfig({
      type: `custom:${NOVA_POSHTA_CARD_TAG}`,
      ...(this.config.entity === undefined ? {} : { entity: this.config.entity }),
      ...(this.config.max_parcels === undefined ? {} : { max_parcels: this.config.max_parcels }),
    });
    tracker.hass = this.hass;
    slot.append(tracker);
    this.tracker = tracker;
    dialog.showModal();
  }

  /** Closes the popup and frees its tracker (and with it a WebGL context). */
  private closePopup(): void {
    if (this.dialog?.open) this.dialog.close();
    this.tracker?.remove();
    this.tracker = undefined;
  }

  private onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    this.openPopup();
  }

  private onDialogPress(event: PointerEvent): void {
    this.pressed = event.target;
  }

  /** A click on the backdrop closes the popup; a drag that ends there (scrolling the doors) does not. */
  private onDialogClick(event: MouseEvent): void {
    const pressed = this.pressed;
    this.pressed = null;
    if (this.dialog && isBackdropClick(pressed, event.target, this.dialog)) this.closePopup();
  }

  // ---- Rendering -----------------------------------------------------------

  protected override render(): TemplateResult {
    if (!this.config) return html``;
    const brief = this.brief();
    const close = text(this.hass, "close");
    return html`
      <ha-card>
        ${this.config.name ? html`<div class="card-title">${this.config.name}</div>` : nothing}
        <div
          class=${brief.opens ? "brief opens" : "brief"}
          role=${brief.opens ? "button" : "img"}
          tabindex=${brief.opens ? "0" : "-1"}
          aria-label=${briefLabel(brief)}
          aria-haspopup=${brief.opens ? "dialog" : "false"}
          @click=${this.openPopup}
          @keydown=${this.onKeydown}
        >
          <canvas></canvas>
        </div>
        ${this.loadError ? html`<div class="error">${this.loadError}</div>` : nothing}
      </ha-card>
      <dialog @close=${this.closePopup} @pointerdown=${this.onDialogPress} @click=${this.onDialogClick}>
        <button class="close" title=${close} aria-label=${close} @click=${this.closePopup}>×</button>
        <div class="tracker"></div>
      </dialog>
    `;
  }

  static override styles: CSSResultGroup = compactCardStyles;
}
