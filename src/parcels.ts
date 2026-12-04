import type { HomeAssistant } from "./types";

/**
 * One parcel, as the integration's sensors list them: those coming to the
 * account in the `parcels` attribute, those it sent in `outgoing`
 * (custom_components/nova_post_fancy_tracker/parcels.py).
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
  /** Who it goes to; only known for parcels the account sent. */
  Recipient: string;
  Delivered: boolean;
}

/** Whether a parcel is coming to the account or was sent by it. */
export type Direction = "incoming" | "outgoing";

/**
 * Where a list came from: no account connected, every account's sensor
 * unavailable (Nova Poshta or the network is down), or real data.
 */
export type ParcelSource = "none" | "unreachable" | "ok";

export interface ParcelList {
  source: ParcelSource;
  /** Parcels coming to the accounts. */
  parcels: Parcel[];
  /** Parcels the accounts sent; a number that is also incoming is not repeated here. */
  outgoing: Parcel[];
}

/** The integration's domain: what the entity registry calls its `platform`. */
export const PLATFORM = "nova_post_fancy_tracker";
export const DEFAULT_MAX_PARCELS = 3;
const MAX_PARCELS_LIMIT = 8;

const PICKUP_CODES = new Set(["7", "8"]);
const TEXT_FIELDS = ["StatusCode", "Status", "WarehouseRecipient", "ScheduledDeliveryDate", "Sender", "Description", "Recipient"] as const;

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
 * Entity ids of the sensors a card reads: `entityId` when given, otherwise
 * every connected account. Ids Home Assistant has no state for are left out.
 */
export function sourceIds(hass: HomeAssistant | undefined, entityId?: string): string[] {
  if (!hass) return [];
  return (entityId ? [entityId] : accountSensors(hass)).filter((id) => hass.states[id] !== undefined);
}

/**
 * Whether the sensors a card is drawn from differ between two `hass` objects.
 * `hass` changes on every state change in the house; a card redraws for its own.
 */
export function sourcesChanged(prev: HomeAssistant | undefined, next: HomeAssistant | undefined, entityId?: string): boolean {
  const before = sourceIds(prev, entityId).map((id) => prev!.states[id]);
  const after = sourceIds(next, entityId).map((id) => next!.states[id]);
  return !prev || before.length !== after.length || before.some((entity, index) => entity !== after[index]);
}

const isReachable = (state: string) => !["unavailable", "unknown"].includes(state);

/**
 * The parcels to show: those of `entityId` when given, otherwise of every
 * connected account, each number once.
 */
export function collectParcels(hass: HomeAssistant | undefined, entityId?: string): ParcelList {
  const sensors = sourceIds(hass, entityId).map((id) => hass!.states[id]);
  if (!sensors.length) return { source: "none", parcels: [], outgoing: [] };

  const reachable = sensors.filter((entity) => isReachable(entity.state));
  if (!reachable.length) return { source: "unreachable", parcels: [], outgoing: [] };

  /** The parcels of one attribute across the accounts, without the numbers in `taken`. */
  const collect = (attribute: string, taken?: Map<string, Parcel>): Map<string, Parcel> => {
    const byNumber = new Map<string, Parcel>();
    for (const entity of reachable) {
      const items = entity.attributes[attribute];
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const parcel = toParcel(item);
        if (parcel && !byNumber.has(parcel.Number) && !taken?.has(parcel.Number)) byNumber.set(parcel.Number, parcel);
      }
    }
    return byNumber;
  };
  const incoming = collect("parcels");
  // One account's outgoing parcel can be another's incoming one: it is shown as incoming.
  const outgoing = collect("outgoing", incoming);
  return { source: "ok", parcels: [...incoming.values()].sort(compare), outgoing: [...outgoing.values()].sort(compare) };
}

/** When Nova Poshta last answered for the card's accounts; undefined when not known. */
export function lastRefresh(hass: HomeAssistant | undefined, entityId?: string): Date | undefined {
  const times = sourceIds(hass, entityId)
    .map((id) => hass!.states[id])
    .filter((entity) => isReachable(entity.state))
    .map((entity) => Date.parse(entity.last_reported ?? entity.last_updated ?? ""))
    .filter((time) => !Number.isNaN(time));
  return times.length ? new Date(Math.max(...times)) : undefined;
}

/** "Sender · contents" (the recipient for a parcel the account sent), whichever of them is known. */
export function parcelTitle(parcel: Parcel, direction: Direction = "incoming"): string {
  const who = direction === "outgoing" ? parcel.Recipient : parcel.Sender;
  return [who, parcel.Description].filter(Boolean).join(" · ") || "Nova Poshta";
}

/** How many parcels the card draws at once: each one is a live animation. */
export function maxParcels(config: { max_parcels?: number }): number {
  const value = config.max_parcels;
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_MAX_PARCELS;
  return Math.min(MAX_PARCELS_LIMIT, Math.max(1, Math.floor(value)));
}
