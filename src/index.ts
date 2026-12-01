import { NOVA_POSHTA_CARD_TAG, NovaPoshtaCard } from "./nova-poshta-card";
import { version } from "../package.json";

// Guard against double registration when the resource is loaded twice.
if (!customElements.get(NOVA_POSHTA_CARD_TAG)) customElements.define(NOVA_POSHTA_CARD_TAG, NovaPoshtaCard);

window.customCards = window.customCards ?? [];
if (!window.customCards.some((card) => card.type === NOVA_POSHTA_CARD_TAG)) {
  window.customCards.push({
    type: NOVA_POSHTA_CARD_TAG,
    name: "Nova Poshta Tracker",
    description: "An animated tracker for a Nova Poshta parcel.",
    preview: true,
    documentationURL: "https://github.com/galayder/ha-nova-post-tracker",
  });
}

console.info(`%c NOVA POSHTA TRACKER %c v${version} `, "color:#fff;background:#da291c", "color:#da291c;background:#fff");
