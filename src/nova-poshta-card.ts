import { LitElement, css, html, nothing, svg, type PropertyValues, type TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { collectParcels, lastRefresh, maxParcels, sourceIds, type ParcelList } from "./parcels";
import { text } from "./strings";
import "./tracker-row";
import type { HassEntity, HomeAssistant, NovaPoshtaCardConfig } from "./types";

export const NOVA_POSHTA_CARD_TAG = "nova-poshta-card";
export const NOVA_POSHTA_CARD_EDITOR_TAG = "nova-poshta-card-editor";

/** Material Design Icons "refresh". */
const REFRESH_ICON =
  "M17.65,6.35C16.2,4.9 14.21,4 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20C15.73,20 18.84,17.45 19.73,14H17.65C16.83,16.33 14.61,18 12,18A6,6 0 0,1 6,12A6,6 0 0,1 12,6C13.66,6 15.14,6.69 16.22,7.78L13,11H20V4L17.65,6.35Z";

/**
 * Every parcel on its way to the connected Nova Poshta accounts, one animated
 * tracker each (src/tracker-row.ts). The parcels come from the integration's
 * sensors (src/parcels.ts); the card itself holds no data and no animation.
 */
export class NovaPoshtaCard extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;

  @state() private config?: NovaPoshtaCardConfig;
  /** True while a refresh asked for with the button is running. */
  @state() private refreshing = false;
  /** When the button last got an answer: a poll that changes nothing leaves no trace in `hass`. */
  @state() private refreshedAt?: Date;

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
    // A tracker row is about three dashboard rows tall.
    return 1 + 3 * Math.max(1, this.shown(this.parcelList()));
  }

  getGridOptions(): Record<string, number> {
    // No `rows`: the card is as tall as its parcels.
    return { columns: 12, min_columns: 6 };
  }

  // ---- Data ----------------------------------------------------------------

  private parcelList(hass = this.hass): ParcelList {
    return collectParcels(hass, this.config?.entity);
  }

  /** How many tracker rows a list is drawn with. */
  private shown(list: ParcelList): number {
    return Math.min(list.parcels.length, maxParcels(this.config ?? {}));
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

  // ---- Rendering -----------------------------------------------------------

  protected override render(): TemplateResult {
    if (!this.config) return html``;
    const list = this.parcelList();
    return html`
      <ha-card>
        ${this.config.name ? html`<div class="card-title">${this.config.name}</div>` : nothing}
        ${this.renderBody(list)} ${list.source === "none" ? nothing : this.renderFooter()}
      </ha-card>
    `;
  }

  private renderBody(list: ParcelList): TemplateResult {
    const themeKey = this.hass?.themes;
    if (list.source === "none") {
      // No account connected yet (or the card picker): the preview pose.
      return html`<nova-poshta-tracker-row .themeKey=${themeKey}></nova-poshta-tracker-row>`;
    }
    if (list.source === "unreachable") {
      return html`<div class="note warning">${text(this.hass, "unreachable")}</div>`;
    }
    if (!list.parcels.length) {
      return html`<div class="note">${text(this.hass, "empty")}</div>`;
    }
    const shown = list.parcels.slice(0, this.shown(list));
    const more = list.parcels.length - shown.length;
    return html`
      ${repeat(
        shown,
        // Keyed by number, so a parcel keeps its animation when the list reorders.
        (parcel) => parcel.Number,
        (parcel) => html`<nova-poshta-tracker-row .parcel=${parcel} .themeKey=${themeKey}></nova-poshta-tracker-row>`,
      )}
      ${more > 0 ? html`<div class="note more">${text(this.hass, "more", more)}</div>` : nothing}
    `;
  }

  /** When the parcels were last fetched, and the button that fetches them now. */
  private renderFooter(): TemplateResult {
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

  static override styles = css`
    :host {
      display: block;
    }
    ha-card {
      overflow: hidden;
    }
    .card-title {
      padding: 16px 6% 0;
      font-size: 16px;
      font-weight: 500;
      color: var(--primary-text-color);
    }
    nova-poshta-tracker-row + nova-poshta-tracker-row {
      border-top: 1px solid var(--divider-color);
    }
    .note {
      padding: 20px 6%;
      text-align: center;
      color: var(--secondary-text-color);
    }
    .note.warning {
      color: var(--warning-color, #ffa600);
    }
    .note.more {
      padding: 10px 6%;
      font-size: 13px;
      border-top: 1px solid var(--divider-color);
    }
    .footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 2px 4% 6px 6%;
      font-size: 12px;
      color: var(--secondary-text-color);
      border-top: 1px solid var(--divider-color);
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
