import { LitElement, html, type TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import { NOVA_POSHTA_CARD_EDITOR_TAG } from "./nova-poshta-card";
import { PLATFORM } from "./parcels";
import type { HomeAssistant, NovaPoshtaCardConfig } from "./types";

const SCHEMA = [
  { name: "entity", selector: { entity: { integration: PLATFORM, domain: "sensor" } } },
  { name: "name", selector: { text: {} } },
  { name: "max_parcels", selector: { number: { min: 1, max: 8, mode: "box" } } },
];

const LABELS: Record<string, string> = {
  entity: "Account (empty = all connected accounts)",
  name: "Title (optional)",
  max_parcels: "Parcels shown at once",
};

/** The card's visual editor: Home Assistant's own form, three fields. */
export class NovaPoshtaCardEditor extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;

  @state() private config?: NovaPoshtaCardConfig;

  setConfig(config: NovaPoshtaCardConfig): void {
    this.config = config;
  }

  protected override render(): TemplateResult {
    if (!this.hass || !this.config) return html``;
    return html`
      <ha-form
        .hass=${this.hass}
        .data=${this.config}
        .schema=${SCHEMA}
        .computeLabel=${(field: { name: string }) => LABELS[field.name] ?? field.name}
        @value-changed=${this.valueChanged}
      ></ha-form>
    `;
  }

  private valueChanged(event: CustomEvent<{ value: NovaPoshtaCardConfig }>): void {
    event.stopPropagation();
    const config = { ...event.detail.value };
    // An emptied text field comes back as "": leave the key out instead.
    if (!config.name) delete config.name;
    if (!config.entity) delete config.entity;
    if (config.max_parcels === undefined || config.max_parcels === null) delete config.max_parcels;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }
}

if (!customElements.get(NOVA_POSHTA_CARD_EDITOR_TAG)) {
  customElements.define(NOVA_POSHTA_CARD_EDITOR_TAG, NovaPoshtaCardEditor);
}
