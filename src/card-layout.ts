/**
 * The measures of the ParcelCard artboard (rives/source/nova-poshta-tracker).
 * The artboard is laid out in CSS pixels: as wide as the canvas, its doors
 * reflowing to that width, and as tall as its content. The host gives the
 * canvas that height, so these must match the file.
 */

/** One door (the ParcelTracker artboard); its width is the card's. */
export const DOOR_HEIGHT = 192;
/** Between doors, and between the tab bar and the first door. */
export const SEAM = 6;
/** The tab bar (44) and the seam under it. */
export const TAB_BAR = 44 + SEAM;

/** The door that says there are no parcels (stage 5): it has no scene under its text. */
export const COMPACT_DOOR_HEIGHT = 117;

/** How tall the door of a view (`TrackerState.stage`) is. */
export function doorHeight(stage: number): number {
  return stage === 5 ? COMPACT_DOOR_HEIGHT : DOOR_HEIGHT;
}

/** The card's height in pixels, given the stage of each door it shows; with none it still holds one door. */
export function cardHeight(stages: readonly number[]): number {
  const heights = stages.length ? stages.map(doorHeight) : [DOOR_HEIGHT];
  return TAB_BAR + heights.reduce((sum, height) => sum + height, 0) + (heights.length - 1) * SEAM;
}

/** The corner radius the doors and the tab bar take from the card; never rounder than a pill. */
export function doorRadius(radiusPx: number): number {
  return Math.min(Math.max(radiusPx, 0) || 0, DOOR_HEIGHT / 2);
}
