import { parcelTitle, type Parcel } from "./parcels";

/** What the Rive view model (ParcelTrackerVM) is given. */
export interface TrackerState {
  /**
   * 0 created, 1 in transit, 2 arrived at branch/postomat, 3 delivered,
   * 4 issue, 5 idle (nothing on the track).
   */
  stage: number;
  /** 0–100 along the track. */
  progress: number;
  isArrived: boolean;
  statusLabel: string;
  etaLabel: string;
  /** The door's header line, upper-cased: who the parcel is from, what it is. */
  title: string;
  /** The tracking number, top right. */
  number: string;
}

type StagePose = Pick<TrackerState, "stage" | "progress" | "isArrived">;

const CREATED: StagePose = { stage: 0, progress: 15, isArrived: false };
const IN_TRANSIT: StagePose = { stage: 1, progress: 55, isArrived: false };
const ARRIVED: StagePose = { stage: 2, progress: 90, isArrived: true };
const DELIVERED: StagePose = { stage: 3, progress: 100, isArrived: false };
const ISSUE: StagePose = { stage: 4, progress: 0, isArrived: false };
const IDLE: StagePose = { stage: 5, progress: 0, isArrived: false };

/** The header of a door that shows no parcel. */
const BRAND = "NOVA POSHTA";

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

/** Shown when the parcel has no `Status` text of its own. */
const STAGE_LABELS = ["Created", "In transit", "Ready for pickup", "Delivered", "Needs attention"];

/** Shown in the card picker and before any account is connected. */
export const PREVIEW_STATE: TrackerState = {
  ...IN_TRANSIT,
  statusLabel: "In transit",
  etaLabel: "Preview · no parcel data yet",
  title: BRAND,
  number: "",
};

/**
 * A door that carries a message instead of a parcel: an empty track for "no
 * parcels", the issue badge when Nova Poshta cannot be reached.
 */
export function noticeState(kind: "empty" | "unreachable", status: string, detail = ""): TrackerState {
  return { ...(kind === "empty" ? IDLE : ISSUE), statusLabel: status, etaLabel: detail, title: BRAND, number: "" };
}

export function poseForStatusCode(code: unknown): StagePose {
  const text = typeof code === "number" ? String(code) : typeof code === "string" ? code.trim() : "";
  return (/^\d+$/.test(text) && POSES[Number(text)]) || ISSUE;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

/**
 * The expected date as shown: "2026-12-03 18:00:00" → "03.12 18:00". A midnight
 * time carries no information and is dropped. Text in another shape is kept.
 */
function deliveryDate(value: unknown): string {
  const raw = text(value);
  const match = /^\d{4}-(\d\d)-(\d\d)(?:[ T](\d\d:\d\d)(?::\d\d)?)?$/.exec(raw);
  if (!match) return raw.replace(/[ T]00:00(:00)?$/, "");
  const [, month, day, time] = match;
  return time && time !== "00:00" ? `${day}.${month} ${time}` : `${day}.${month}`;
}

export function trackerState(parcel: Parcel | undefined): TrackerState {
  if (!parcel) return PREVIEW_STATE;
  const pose = poseForStatusCode(parcel.StatusCode);
  const date = deliveryDate(parcel.ScheduledDeliveryDate);
  const warehouse = text(parcel.WarehouseRecipient);
  // Once it has arrived, where to collect it matters more than the date.
  const details = pose.stage >= 2 ? [warehouse, date] : [date, warehouse];
  return {
    ...pose,
    statusLabel: text(parcel.Status) || STAGE_LABELS[pose.stage],
    etaLabel: details.filter(Boolean).join(" · "),
    title: parcelTitle(parcel).toLocaleUpperCase("uk"),
    number: parcel.Number,
  };
}
