import { parcelTitle, type Direction, type Parcel } from "./parcels";
import { text as translated } from "./strings";
import type { HomeAssistant } from "./types";

/** What the Rive view model (ParcelTrackerVM) is given. */
export interface TrackerState {
  /**
   * Which view the door shows: 0 created and 4 issue are the parcel with a
   * line of advice; 1 in transit, 2 arrived at the branch or parcel locker and
   * 3 delivered are the track; 5 idle (the "no parcels" door) is the two text
   * lines alone, with no header and no track.
   */
  stage: number;
  /** 0–100 along the track: where the truck is, how much of the line is red. */
  progress: number;
  isArrived: boolean;
  /** What stands at the end of the track. */
  place: Place;
  /** The advice beside the parcel in the created and issue views. */
  hint: string;
  statusLabel: string;
  etaLabel: string;
  /** The door's header line, upper-cased: who the parcel is from (or going to), what it is. */
  title: string;
  /** The tracking number as shown, top right. */
  number: string;
}

/** Where the parcel is handed over: 0 a branch, 1 a parcel locker, 2 an address. */
export type Place = 0 | 1 | 2;

type StagePose = Pick<TrackerState, "stage" | "progress" | "isArrived">;

/** The truck between two of the track's four stops (at 0, 33, 67 and 100). */
const onTheWay = (progress: number): StagePose => ({ stage: 1, progress, isArrived: false });

const CREATED: StagePose = { stage: 0, progress: 0, isArrived: false };
const ARRIVED: StagePose = { stage: 2, progress: 100, isArrived: true };
const DELIVERED: StagePose = { stage: 3, progress: 100, isArrived: false };
const ISSUE: StagePose = { stage: 4, progress: 0, isArrived: false };
const IDLE: StagePose = { stage: 5, progress: 0, isArrived: false };

/** The header of a door that shows no parcel. */
const BRAND = "NOVA POSHTA";

/** Nova Poshta `StatusCode` → pose. Codes not listed are shown as an issue. */
const POSES: Record<number, StagePose> = {
  1: CREATED,
  4: onTheWay(12), // in the sender's city
  41: onTheWay(12), // the same, when both cities are one
  5: onTheWay(50), // on the road to the recipient's city
  6: onTheWay(78), // in the recipient's city
  101: onTheWay(84), // with the courier
  7: ARRIVED, // at the branch
  8: ARRIVED, // in the parcel locker
  9: DELIVERED,
  10: DELIVERED,
  11: DELIVERED,
};

/** Shown when the parcel has no `Status` text of its own. */
const STAGE_LABELS = ["Created", "In transit", "Ready for pickup", "Delivered", "Needs attention"];

/** Shown in the card picker and before any account is connected. */
export const PREVIEW_STATE: TrackerState = {
  ...onTheWay(50),
  place: 0,
  hint: "",
  statusLabel: "In transit",
  etaLabel: "Preview · no parcel data yet",
  title: BRAND,
  number: "",
};

/**
 * A door that carries a message instead of a parcel: just the text for "no
 * parcels", the parcel with a warning when Nova Poshta cannot be reached.
 */
export function noticeState(kind: "empty" | "unreachable", status: string, detail = ""): TrackerState {
  const pose = kind === "empty" ? IDLE : ISSUE;
  return { ...pose, place: 0, hint: "", statusLabel: status, etaLabel: detail, title: BRAND, number: "" };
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

/**
 * Where the parcel is, or will be, handed over. Nova Poshta's code says so
 * once it is there (8: in a parcel locker) or with the courier (101); before
 * that the destination's name does ("Поштомат №3214").
 */
export function placeFor(parcel: Parcel): Place {
  const code = text(parcel.StatusCode);
  if (code === "101") return 2;
  if (code === "8") return 1;
  return /по[шч]томат|postomat|parcel locker/i.test(text(parcel.WarehouseRecipient)) ? 1 : 0;
}

/** A tracking number as Nova Poshta prints it: "20 4500 0000 0001". Anything but 14 digits is left as it is. */
export function shownNumber(value: unknown): string {
  const raw = text(value);
  return /^\d{14}$/.test(raw) ? raw.replace(/^(\d\d)(\d{4})(\d{4})(\d{4})$/, "$1 $2 $3 $4") : raw;
}

/** The advice of the views without a track. */
function hintFor(stage: number, direction: Direction, hass: HomeAssistant | undefined): string {
  if (stage === 0) return translated(hass, direction === "outgoing" ? "hintCreatedOutgoing" : "hintCreated");
  return stage === 4 ? translated(hass, "hintIssue") : "";
}

export function trackerState(parcel: Parcel | undefined, direction: Direction = "incoming", hass?: HomeAssistant): TrackerState {
  if (!parcel) return PREVIEW_STATE;
  const pose = poseForStatusCode(parcel.StatusCode);
  const date = deliveryDate(parcel.ScheduledDeliveryDate);
  const warehouse = text(parcel.WarehouseRecipient);
  // Once it has arrived, where to collect it matters more than the date.
  const details = pose.stage >= 2 ? [warehouse, date] : [date, warehouse];
  return {
    ...pose,
    place: placeFor(parcel),
    hint: hintFor(pose.stage, direction, hass),
    statusLabel: text(parcel.Status) || STAGE_LABELS[pose.stage],
    etaLabel: details.filter(Boolean).join(" · "),
    title: parcelTitle(parcel, direction).toLocaleUpperCase("uk"),
    number: shownNumber(parcel.Number),
  };
}
