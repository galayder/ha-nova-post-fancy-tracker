// Minimal Home Assistant frontend types used by the card.

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  /** ISO time of the last state or attribute change. */
  last_updated?: string;
  /** ISO time the integration last wrote the state, changed or not. */
  last_reported?: string;
}

export interface HomeAssistant {
  states: Record<string, HassEntity>;
  /** The entity registry: `platform` is the integration an entity belongs to. */
  entities?: Record<string, { platform?: string }>;
  /** The interface language, e.g. "uk" or "en-GB". */
  language?: string;
  callService?(domain: string, service: string, data?: Record<string, unknown>): Promise<unknown>;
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
