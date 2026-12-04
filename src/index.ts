import { NOVA_POSHTA_CARD_TAG, NovaPoshtaCard } from "./nova-poshta-card";
import { NOVA_POSHTA_COMPACT_CARD_TAG, NovaPoshtaCompactCard } from "./nova-poshta-compact-card";
import { version } from "../package.json";

// Guard against double registration when the resource is loaded twice.
if (!customElements.get(NOVA_POSHTA_CARD_TAG)) customElements.define(NOVA_POSHTA_CARD_TAG, NovaPoshtaCard);
if (!customElements.get(NOVA_POSHTA_COMPACT_CARD_TAG)) customElements.define(NOVA_POSHTA_COMPACT_CARD_TAG, NovaPoshtaCompactCard);

window.customCards = window.customCards ?? [];
if (!window.customCards.some((card) => card.type === NOVA_POSHTA_CARD_TAG)) {
  window.customCards.push({
    type: NOVA_POSHTA_CARD_TAG,
    name: "Nova Post Fancy Tracker",
    description: "Animated trackers for every Nova Poshta parcel on its way to you.",
    preview: true,
    documentationURL: "https://github.com/galayder/ha-nova-post-fancy-tracker",
  });
}
if (!window.customCards.some((card) => card.type === NOVA_POSHTA_COMPACT_CARD_TAG)) {
  window.customCards.push({
    type: NOVA_POSHTA_COMPACT_CARD_TAG,
    name: "Nova Post Fancy Tracker (compact)",
    description: "One parcel and the total on a small card; tap for the full tracker.",
    preview: true,
    documentationURL: "https://github.com/galayder/ha-nova-post-fancy-tracker",
  });
}

console.info(`%c NOVA POST FANCY TRACKER %c v${version} `, "color:#fff;background:#da291c", "color:#da291c;background:#fff");
