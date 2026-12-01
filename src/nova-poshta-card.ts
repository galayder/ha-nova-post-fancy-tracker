import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { accountSensors, collectParcels, maxParcels, type ParcelList } from "./parcels";
import { text } from "./strings";
import "./tracker-row";
import type { HassEntity, HomeAssistant, NovaPoshtaCardConfig } from "./types";

export const NOVA_POSHTA_CARD_TAG = "nova-poshta-card";
export const NOVA_POSHTA_CARD_EDITOR_TAG = "nova-poshta-card-editor";

/**
 * Every parcel on its way to the connected Nova Poshta accounts, one animated
 * tracker each (src/tracker-row.ts). The parcels come from the integration's
 * sensors (src/parcels.ts); the card itself holds no data and no animation.
 */
export class NovaPoshtaCard extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;

  @state() private config?: NovaPoshtaCardConfig;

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
    if (!hass) return [];
    const ids = this.config?.entity ? [this.config.entity] : accountSensors(hass);
    return ids.map((id) => hass.states[id]);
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
    return html`
      <ha-card>
        ${this.config.name ? html`<div class="card-title">${this.config.name}</div>` : nothing}
        ${this.renderBody(this.parcelList())}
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
      padding: 10px 6% 14px;
      font-size: 13px;
      border-top: 1px solid var(--divider-color);
    }
  `;
}
