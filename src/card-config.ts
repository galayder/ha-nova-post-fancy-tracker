import type { NovaPoshtaCardConfig } from "./types";

/** A card's YAML, checked: a copy of it, or an error Home Assistant shows in the card's place. */
export function checkConfig(config: unknown): NovaPoshtaCardConfig {
  if (!config || typeof config !== "object") throw new Error("Invalid configuration");
  const { entity, name, max_parcels: max } = config as Record<string, unknown>;
  if (entity !== undefined && typeof entity !== "string") {
    throw new Error("'entity' must be an entity id, e.g. sensor.nova_poshta_parcels");
  }
  if (name !== undefined && typeof name !== "string") throw new Error("'name' must be text");
  if (max !== undefined && typeof max !== "number") throw new Error("'max_parcels' must be a number");
  return { ...(config as NovaPoshtaCardConfig) };
}
