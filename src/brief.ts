import type { Direction, Parcel, ParcelList } from "./parcels";
import { parcelCount, text, type StringKey } from "./strings";
import { PREVIEW_STATE, poseForStatusCode, trackerState } from "./tracker-state";
import type { HomeAssistant } from "./types";

/** What the compact card shows: one parcel in two lines, and how many there are. */
export interface Brief {
  /** Line one, left: who the parcel is from (or going to) and what it is; the brand for a notice. */
  title: string;
  /** Line one, right: the parcel's stage in a word or two; empty for a notice. */
  status: string;
  /** Line two, left: where and when; the message of a notice. */
  detail: string;
  /** Line two, right: "3 parcels"; empty when there is nothing to count. */
  total: string;
  /** `TrackerState.stage` of the parcel; 5 with no parcels and in the preview, 4 when unreachable. */
  stage: number;
  /** 0–100: how much of the card's hairline is red. */
  progress: number;
  /** The tab the parcel is on: the one the popup opens on. */
  tab: Direction;
  /** Whether a tap opens the popup. */
  opens: boolean;
}

/** The header of a card that shows no parcel. */
const BRAND = "NOVA POSHTA";

/** `TrackerState.stage` → the word for it. */
const STAGE_KEYS: StringKey[] = ["stageCreated", "stageTransit", "stagePickup", "stageDelivered", "stageIssue"];

/**
 * A parcel's stage in a word or two. Nova Poshta's own sentence is too long
 * for the compact card; the door in the popup carries it.
 */
export function shortStatus(parcel: Parcel, hass?: HomeAssistant): string {
  if (parcel.StatusCode.trim() === "101") return text(hass, "stageCourier");
  return text(hass, STAGE_KEYS[poseForStatusCode(parcel.StatusCode).stage] ?? "stageIssue");
}

/** A card that carries a message instead of a parcel. */
function notice(detail: string, stage: number, opens: boolean): Brief {
  return { title: BRAND, status: "", detail, total: "", stage, progress: 0, tab: "incoming", opens };
}

/**
 * The compact card for a list: the parcel the tracker would put first (the
 * first incoming one, or with none the first outgoing one) and the number of
 * parcels in both lists; a message when there is nothing to show.
 */
export function briefFor(list: ParcelList, hass?: HomeAssistant): Brief {
  // No account connected yet (or the card picker): nothing to open.
  if (list.source === "none") return notice(PREVIEW_STATE.etaLabel, 5, false);
  if (list.source === "unreachable") return notice(text(hass, "unreachable"), 4, true);

  const tab: Direction = list.parcels.length ? "incoming" : "outgoing";
  const parcel = list.parcels[0] ?? list.outgoing[0];
  if (!parcel) return notice(text(hass, "empty"), 5, true);

  const state = trackerState(parcel, tab, hass);
  return {
    title: state.title,
    status: shortStatus(parcel, hass),
    detail: state.etaLabel,
    total: parcelCount(hass, list.parcels.length + list.outgoing.length),
    stage: state.stage,
    progress: state.progress,
    tab,
    opens: true,
  };
}

/** The card in one line, for a screen reader: its texts in reading order, the empty ones left out. */
export function briefLabel(brief: Brief): string {
  return [brief.title, brief.status, brief.detail, brief.total].filter(Boolean).join(", ");
}
