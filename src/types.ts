// Minimal Home Assistant frontend types used by the card.

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

export interface HomeAssistant {
  states: Record<string, HassEntity>;
  /** The entity registry: `platform` is the integration an entity belongs to. */
  entities?: Record<string, { platform?: string }>;
  /** The interface language, e.g. "uk" or "en-GB". */
  language?: string;
  themes?: { darkMode?: boolean } & Record<string, unknown>;
}

export interface NovaPoshtaCardConfig {
  type: string;
  /** One account's parcels sensor. Without it, every connected account is shown. */
  entity?: string;
  /** Title shown above the parcels. */
  name?: string;
  /** How many parcels are drawn at once (1–8, default 3). */
  max_parcels?: number;
}

export interface CustomCardEntry {
  type: string;
  name: string;
  description: string;
  preview?: boolean;
  documentationURL?: string;
}

declare global {
  interface Window {
    customCards?: CustomCardEntry[];
  }
}
