import { LitElement, css, html, nothing, svg, type CSSResultGroup, type PropertyValues, type TemplateResult } from "lit";
import { property, query, state } from "lit/decorators.js";
import { cardHeight } from "./card-layout";
import { CardScene } from "./card-scene";
import { doorsFor, type Doors } from "./doors";
import { collectParcels, lastRefresh, maxParcels, sourceIds, type Direction, type ParcelList } from "./parcels";
import { tabLabel, text } from "./strings";
import type { HassEntity, HomeAssistant, NovaPoshtaCardConfig } from "./types";

export const NOVA_POSHTA_CARD_TAG = "nova-poshta-card";
export const NOVA_POSHTA_CARD_EDITOR_TAG = "nova-poshta-card-editor";

/** Material Design Icons "refresh". */
const REFRESH_ICON =
  "M17.65,6.35C16.2,4.9 14.21,4 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20C15.73,20 18.84,17.45 19.73,14H17.65C16.83,16.33 14.61,18 12,18A6,6 0 0,1 6,12A6,6 0 0,1 12,6C13.66,6 15.14,6.69 16.22,7.78L13,11H20V4L17.65,6.35Z";

/**
 * The parcels of the connected Nova Poshta accounts, in two tabs: those on
 * their way to the accounts and those the accounts sent. Each is an animated
 * locker door. Tabs and doors are one Rive scene on one canvas
 * (src/card-scene.ts); the parcels come from the integration's sensors
 * (src/parcels.ts). The card holds no data and no animation: it hands the
 * scene the doors to show (src/doors.ts) and sizes the canvas to them.
 */
export class NovaPoshtaCard extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;

  @state() protected config?: NovaPoshtaCardConfig;
  /** True while a refresh asked for with the button is running. */
  @state() private refreshing = false;
  /** When the button last got an answer: a poll that changes nothing leaves no trace in `hass`. */
  @state() private refreshedAt?: Date;
  /** The corner radius of the card's inside, in pixels: the doors are drawn with it. */
  @state() private radius = 12;
  /** The tab the scene shows; a click on a tab is handled in the scene and reported here. */
  @state() private tab: Direction = "incoming";
  @state() private loadError?: string;

  @query("canvas") private canvas?: HTMLCanvasElement;

  private scene?: CardScene;
  private resizeObserver?: ResizeObserver;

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
    if (!config || typeof config !== "object") throw new Error("Invalid configuration");
    if (config.entity !== undefined && typeof config.entity !== "string") {
      throw new Error("'entity' must be an entity id, e.g. sensor.nova_poshta_parcels");
    }
    if (config.name !== undefined && typeof config.name !== "string") {
      throw new Error("'name' must be text");
    }
    if (config.max_parcels !== undefined && typeof config.max_parcels !== "number") {
      throw new Error("'max_parcels' must be a number");
    }
    this.config = { ...config };
  }

  getCardSize(): number {
    // A door is about three dashboard rows tall; the tab bar and the footer one each.
    return 2 + 3 * this.doors(this.tab).doors.length;
  }

  getGridOptions(): Record<string, number> {
    // No `rows`: the card is as tall as its parcels.
    return { columns: 12, min_columns: 6 };
  }

  // ---- Data ----------------------------------------------------------------

  /** The parcels the card shows. */
  protected parcelList(hass = this.hass): ParcelList {
    return collectParcels(hass, this.config?.entity);
  }

  /** The doors a tab shows. */
  private doors(tab: Direction, list = this.parcelList()): Doors {
    return doorsFor(list, tab, maxParcels(this.config ?? {}), this.hass);
  }

  /** The sensor states the card is drawn from. */
  private sources(hass: HomeAssistant | undefined): (HassEntity | undefined)[] {
    return sourceIds(hass, this.config?.entity).map((id) => hass!.states[id]);
  }

  /** Asks Nova Poshta again now, instead of waiting for the next 15-minute poll. */
  private async refresh(): Promise<void> {
    const ids = sourceIds(this.hass, this.config?.entity);
    if (this.refreshing || !ids.length || !this.hass?.callService) return;
    this.refreshing = true;
    try {
      // Resolves once the integration has polled; also works while unavailable.
      await this.hass.callService("homeassistant", "update_entity", { entity_id: ids });
      this.refreshedAt = new Date();
    } catch {
      // The card shows the outcome: the sensors stay as they were.
    } finally {
      this.refreshing = false;
    }
  }

  /** "19:15": when the shown data was last confirmed by Nova Poshta. */
  private updatedTime(): string | undefined {
    const polled = lastRefresh(this.hass, this.config?.entity);
    if (!polled) return undefined;
    const time = this.refreshedAt && this.refreshedAt > polled ? this.refreshedAt : polled;
    return time.toLocaleTimeString(this.hass?.language, { hour: "2-digit", minute: "2-digit" });
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    if (changed.size === 1 && changed.has("hass")) {
      // hass changes on every state change in the house: only ours matter.
      const prev = changed.get("hass") as HomeAssistant | undefined;
      if (!prev || prev.themes !== this.hass?.themes || prev.language !== this.hass?.language) return true;
      const before = this.sources(prev);
      const after = this.sources(this.hass);
      return before.length !== after.length || before.some((entity, index) => entity !== after[index]);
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
    this.destroyScene();
  }

  private createScene(): void {
    this.destroyScene();
    const canvas = this.canvas;
    if (!canvas || !this.isConnected) return;
    this.loadError = undefined;
    const scene: CardScene = new CardScene(canvas, {
      onReady: () => this.scene === scene && this.requestUpdate(),
      onTab: (tab) => {
        if (this.scene === scene) this.tab = tab;
      },
      onError: (message) => {
        if (this.scene === scene) this.loadError = message;
      },
    });
    this.scene = scene;
    this.resizeObserver = new ResizeObserver(() => this.fitCanvas());
    this.resizeObserver.observe(canvas);
  }

  private destroyScene(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.scene?.destroy();
    this.scene = undefined;
    // A new scene starts on the first tab.
    this.tab = "incoming";
  }

  /** Makes the canvas as tall as the selected tab's doors, and the scene follow. */
  private fitCanvas(): void {
    const canvas = this.canvas;
    if (!canvas) return;
    const height = `${cardHeight(this.doors(this.tab).doors.map((door) => door.state.stage))}px`;
    if (canvas.style.height !== height) canvas.style.height = height;
    this.scene?.resize();
  }

  protected override updated(): void {
    if (!this.config) return;
    if (!this.scene) this.createScene();
    this.measureRadius();
    const list = this.parcelList();
    const incoming = this.doors("incoming", list);
    const outgoing = this.doors("outgoing", list);
    this.scene?.update({
      incoming: incoming.doors,
      outgoing: outgoing.doors,
      incomingLabel: tabLabel(this.hass, "incoming", incoming.total),
      outgoingLabel: tabLabel(this.hass, "outgoing", outgoing.total),
      radius: this.radius,
    });
    this.fitCanvas();
  }

  /** The theme decides the card's radius and border; the doors follow. */
  private measureRadius(): void {
    const card = this.renderRoot.querySelector("ha-card");
    if (!card) return;
    const style = getComputedStyle(card);
    const outer = parseFloat(style.borderTopLeftRadius);
    if (!Number.isFinite(outer)) return;
    const radius = Math.max(0, outer - (parseFloat(style.borderTopWidth) || 0));
    if (radius !== this.radius) this.radius = radius;
  }

  // ---- Rendering -----------------------------------------------------------

  protected override render(): TemplateResult {
    if (!this.config) return html``;
    const list = this.parcelList();
    const { more } = this.doors(this.tab, list);
    return html`
      <ha-card>
        ${this.config.name ? html`<div class="card-title">${this.config.name}</div>` : nothing}
        <canvas></canvas>
        ${this.loadError ? html`<div class="error">${this.loadError}</div>` : nothing}
        ${more > 0 ? html`<div class="note more">${text(this.hass, "more", more)}</div>` : nothing}
        ${list.source === "none" ? nothing : this.renderFooter()}
      </ha-card>
    `;
  }

  /** When the parcels were last fetched, and the button that fetches them now. */
  protected renderFooter(): TemplateResult {
    const time = this.updatedTime();
    const label = text(this.hass, "refresh");
    return html`
      <div class="footer">
        <span>${time ? text(this.hass, "updated", time) : nothing}</span>
        <button
          class=${this.refreshing ? "spinning" : ""}
          title=${label}
          aria-label=${label}
          ?disabled=${this.refreshing}
          @click=${this.refresh}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">${svg`<path d=${REFRESH_ICON}></path>`}</svg>
        </button>
      </div>
    `;
  }

  static override styles: CSSResultGroup = css`
    :host {
      display: block;
    }
    ha-card {
      overflow: hidden;
    }
    canvas {
      display: block;
      width: 100%;
      /* The height is set for the selected tab: its first door and a peek of the second (fitCanvas). */
    }
    .error {
      padding: 8px 16px;
      color: var(--error-color, #db4437);
    }
    .card-title {
      padding: 16px 6% 12px;
      font-size: 16px;
      font-weight: 500;
      color: var(--primary-text-color);
    }
    .note {
      text-align: center;
      color: var(--secondary-text-color);
    }
    .note.more {
      padding: 6px 6% 10px;
      font-size: 13px;
    }
    .footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 2px 4% 6px 6%;
      font-size: 12px;
      color: var(--secondary-text-color);
    }
    .footer button {
      flex: none;
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: none;
      color: inherit;
      cursor: pointer;
    }
    .footer button:hover,
    .footer button:focus-visible {
      background: color-mix(in srgb, currentColor 12%, transparent);
      outline: none;
    }
    .footer button:disabled {
      cursor: default;
    }
    .footer svg {
      width: 20px;
      height: 20px;
      fill: currentColor;
    }
    .footer .spinning svg {
      animation: spin 0.9s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .footer .spinning svg {
        animation: none;
        opacity: 0.5;
      }
    }
  `;
}
