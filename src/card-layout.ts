/**
 * The measures of the ParcelCard artboard (rives/source/nova-poshta-tracker).
 * The artboard is laid out in CSS pixels: as wide as the canvas, its doors
 * reflowing to that width, and as tall as the canvas, its doors scrolling
 * under the tab bar. The host picks the canvas's height from these, so they
 * must match the file.
 */

/** One door (the ParcelTracker artboard); its width is the card's. */
export const DOOR_HEIGHT = 152;
/** Between doors, and between the tab bar and the first door. */
export const SEAM = 6;
/** The tab bar (44) and the seam under it. */
export const TAB_BAR = 44 + SEAM;

/** The door that says there are no parcels (stage 5): its two lines of text, with no header above and no scene below. */
export const COMPACT_DOOR_HEIGHT = 74;

/** The compact card (the ParcelBrief artboard); its width is the card's. */
export const BRIEF_HEIGHT = 64;

/** How tall the door of a view (`TrackerState.stage`) is. */
export function doorHeight(stage: number): number {
  return stage === 5 ? COMPACT_DOOR_HEIGHT : DOOR_HEIGHT;
}

/** How much of the second door shows under the first, as a hint that the list scrolls. */
export const PEEK = 0.2;

/**
 * The card's height in pixels, given the stage of each door of the tab on
 * show; with none it still holds one door. One door is shown whole. Of more,
 * the first is whole and a fifth of the second shows; the scene scrolls to the rest.
 */
export function cardHeight(stages: readonly number[]): number {
  const [first = DOOR_HEIGHT, second] = stages.map(doorHeight);
  return TAB_BAR + first + (second === undefined ? 0 : SEAM + Math.round(second * PEEK));
}

/** The corner radius the doors and the tab bar take from the card; never rounder than a pill. */
export function doorRadius(radiusPx: number): number {
  return Math.min(Math.max(radiusPx, 0) || 0, DOOR_HEIGHT / 2);
}

/** The compact card's place in a sections dashboard. No `rows`: a row is lower than the card, and a title makes it taller. */
export const BRIEF_GRID: Record<string, number> = { columns: 12, min_columns: 6 };
