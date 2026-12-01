import type { HomeAssistant } from "./types";

/**
 * One parcel, as the integration's sensors list them in their `parcels`
 * attribute (custom_components/nova_poshta_tracker/parcels.py).
 */
export interface Parcel {
  Number: string;
  /** Nova Poshta's status code; see tracker-state.ts. */
  StatusCode: string;
  /** Status text from Nova Poshta. */
  Status: string;
  /** Where it is collected. */
  WarehouseRecipient: string;
  /** Expected date, "YYYY-MM-DD HH:MM:SS" or "". */
  ScheduledDeliveryDate: string;
  Sender: string;
  /** What is inside. */
  Description: string;
  Delivered: boolean;
}

/**
 * Where a list came from: no account connected, every account's sensor
 * unavailable (Nova Poshta or the network is down), or real data.
 */
export type ParcelSource = "none" | "unreachable" | "ok";

export interface ParcelList {
  source: ParcelSource;
  parcels: Parcel[];
}

/** The integration's domain: what the entity registry calls its `platform`. */
export const PLATFORM = "nova_poshta_tracker";
export const DEFAULT_MAX_PARCELS = 3;
const MAX_PARCELS_LIMIT = 8;

const PICKUP_CODES = new Set(["7", "8"]);
const TEXT_FIELDS = ["StatusCode", "Status", "WarehouseRecipient", "ScheduledDeliveryDate", "Sender", "Description"] as const;

/** Entity ids of the connected accounts' parcel sensors, sorted. */
export function accountSensors(hass: HomeAssistant): string[] {
  return Object.entries(hass.entities ?? {})
    .filter(([id, entry]) => entry.platform === PLATFORM && id.startsWith("sensor."))
    .map(([id]) => id)
    .sort();
}

function toParcel(item: unknown): Parcel | undefined {
  if (!item || typeof item !== "object") return undefined;
  const raw = item as Record<string, unknown>;
  if (typeof raw.Number !== "string" || !raw.Number) return undefined;
  const parcel = { Number: raw.Number, Delivered: raw.Delivered === true } as Parcel;
  for (const field of TEXT_FIELDS) parcel[field] = typeof raw[field] === "string" ? (raw[field] as string) : "";
  return parcel;
}

/** Ready for pickup first, then by expected date (undated last), delivered at the end. */
function compare(a: Parcel, b: Parcel): number {
  const key = (p: Parcel) =>
    [PICKUP_CODES.has(p.StatusCode) ? "0" : "1", p.Delivered ? "1" : "0", p.ScheduledDeliveryDate || "9999", p.Number].join("|");
  return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
}

/**
 * The parcels to show: those of `entityId` when given, otherwise of every
 * connected account, each number once.
 */
export function collectParcels(hass: HomeAssistant | undefined, entityId?: string): ParcelList {
  if (!hass) return { source: "none", parcels: [] };
  const sensors = (entityId ? [entityId] : accountSensors(hass))
    .map((id) => hass.states[id])
    .filter((entity) => entity !== undefined);
  if (!sensors.length) return { source: "none", parcels: [] };

  const reachable = sensors.filter((entity) => !["unavailable", "unknown"].includes(entity.state));
  if (!reachable.length) return { source: "unreachable", parcels: [] };

  const byNumber = new Map<string, Parcel>();
  for (const entity of reachable) {
    const items = entity.attributes.parcels;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const parcel = toParcel(item);
      if (parcel && !byNumber.has(parcel.Number)) byNumber.set(parcel.Number, parcel);
    }
  }
  return { source: "ok", parcels: [...byNumber.values()].sort(compare) };
}

/** "Sender · contents", whichever of them is known. */
export function parcelTitle(parcel: Parcel): string {
  return [parcel.Sender, parcel.Description].filter(Boolean).join(" · ") || "Nova Poshta";
}

/** How many parcels the card draws at once: each one is a live animation. */
export function maxParcels(config: { max_parcels?: number }): number {
  const value = config.max_parcels;
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_MAX_PARCELS;
  return Math.min(MAX_PARCELS_LIMIT, Math.max(1, Math.floor(value)));
}
