import type { HassEntity } from "./types";

/** What the Rive view model (ParcelTrackerVM) is given. */
export interface TrackerState {
  /** 0 created, 1 in transit, 2 arrived at branch/postomat, 3 delivered, 4 issue. */
  stage: number;
  /** 0–100 along the track. */
  progress: number;
  isArrived: boolean;
  statusLabel: string;
  etaLabel: string;
}

type StagePose = Pick<TrackerState, "stage" | "progress" | "isArrived">;

const CREATED: StagePose = { stage: 0, progress: 15, isArrived: false };
const IN_TRANSIT: StagePose = { stage: 1, progress: 55, isArrived: false };
const ARRIVED: StagePose = { stage: 2, progress: 90, isArrived: true };
const DELIVERED: StagePose = { stage: 3, progress: 100, isArrived: false };
const ISSUE: StagePose = { stage: 4, progress: 0, isArrived: false };

/** Nova Poshta `StatusCode` → pose. Codes not listed are shown as an issue. */
const POSES: Record<number, StagePose> = {
  1: CREATED,
  4: IN_TRANSIT,
  5: IN_TRANSIT,
  6: IN_TRANSIT,
  41: IN_TRANSIT,
  101: IN_TRANSIT,
  7: ARRIVED,
  8: ARRIVED,
  9: DELIVERED,
  10: DELIVERED,
  11: DELIVERED,
};

/** Shown when the sensor has no `Status` text of its own. */
const STAGE_LABELS = ["Created", "In transit", "Ready for pickup", "Delivered", "Needs attention"];

/** Shown in the card picker and while the entity is missing or unavailable. */
export const PREVIEW_STATE: TrackerState = {
  ...IN_TRANSIT,
  statusLabel: "In transit",
  etaLabel: "Preview · no parcel data yet",
};

export function poseForStatusCode(code: unknown): StagePose {
  const text = typeof code === "number" ? String(code) : typeof code === "string" ? code.trim() : "";
  return (/^\d+$/.test(text) && POSES[Number(text)]) || ISSUE;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

/** "2026-12-02 00:00:00" → "2026-12-02": a midnight time carries no information. */
function deliveryDate(value: unknown): string {
  return text(value).replace(/[ T]00:00(:00)?$/, "");
}

/** True when the entity has no parcel status to show. */
export function isUnavailable(entity: HassEntity | undefined): boolean {
  return !entity || ["", "unavailable", "unknown", "none"].includes(entity.state.trim().toLowerCase());
}

export function trackerState(entity: HassEntity | undefined): TrackerState {
  if (isUnavailable(entity)) return PREVIEW_STATE;
  const pose = poseForStatusCode(entity!.state);
  const attrs = entity!.attributes;
  const date = deliveryDate(attrs.ScheduledDeliveryDate);
  const warehouse = text(attrs.WarehouseRecipient);
  // Once it has arrived, where to collect it matters more than the date.
  const details = pose.stage >= 2 ? [warehouse, date] : [date, warehouse];
  return {
    ...pose,
    statusLabel: text(attrs.Status) || STAGE_LABELS[pose.stage],
    etaLabel: details.filter(Boolean).join(" · "),
  };
}
