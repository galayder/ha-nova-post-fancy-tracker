// Minimal Home Assistant frontend types used by the card.

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

export interface HomeAssistant {
  states: Record<string, HassEntity>;
  themes?: { darkMode?: boolean } & Record<string, unknown>;
}

export interface NovaPoshtaCardConfig {
  type: string;
  /** The REST sensor whose state is the parcel's StatusCode. */
  entity?: string;
  /** Title shown above the tracker. Defaults to the entity's friendly name. */
  name?: string;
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
