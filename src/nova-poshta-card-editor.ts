import { LitElement, html, type TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import { NOVA_POSHTA_CARD_EDITOR_TAG } from "./nova-poshta-card";
import type { HomeAssistant, NovaPoshtaCardConfig } from "./types";

const SCHEMA = [
  { name: "entity", selector: { entity: { domain: "sensor" } } },
  { name: "name", selector: { text: {} } },
];

const LABELS: Record<string, string> = {
  entity: "Parcel sensor (state = StatusCode)",
  name: "Name (optional)",
};

/** The card's visual editor: Home Assistant's own form, two fields. */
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
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
  }
}

if (!customElements.get(NOVA_POSHTA_CARD_EDITOR_TAG)) {
  customElements.define(NOVA_POSHTA_CARD_EDITOR_TAG, NovaPoshtaCardEditor);
}
