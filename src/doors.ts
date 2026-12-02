import type { Direction, ParcelList } from "./parcels";
import { text } from "./strings";
import { PREVIEW_STATE, noticeState, trackerState, type TrackerState } from "./tracker-state";
import type { HomeAssistant } from "./types";

/** One locker door of a tab. */
export interface Door {
  /** Stable across updates, so a parcel keeps its door: the parcel's number, or a word for a notice. */
  key: string;
  state: TrackerState;
}

export interface Doors {
  doors: Door[];
  /** How many parcels the tab holds. */
  total: number;
  /** How many of them are not shown. */
  more: number;
}

/**
 * The doors a tab shows: its first `max` parcels, or a single door carrying a
 * message when there is nothing to list.
 */
export function doorsFor(list: ParcelList, tab: Direction, max: number, hass: HomeAssistant | undefined): Doors {
  const notice = (key: string, state: TrackerState): Doors => ({ doors: [{ key, state }], total: 0, more: 0 });
  // No account connected yet (or the card picker): the preview pose.
  if (list.source === "none") return notice("preview", PREVIEW_STATE);
  if (list.source === "unreachable") return notice("unreachable", noticeState("unreachable", text(hass, "unreachable")));
  const parcels = tab === "outgoing" ? list.outgoing : list.parcels;
  if (!parcels.length) {
    return notice("empty", noticeState("empty", text(hass, tab === "outgoing" ? "emptyOutgoing" : "empty")));
  }
  const shown = parcels.slice(0, max);
  return {
    doors: shown.map((parcel) => ({ key: parcel.Number, state: trackerState(parcel, tab, hass) })),
    total: parcels.length,
    more: parcels.length - shown.length,
  };
}
