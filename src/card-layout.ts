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

/** The card's height in pixels; an empty tab still shows one door (a notice). */
export function cardHeight(doors: number): number {
  const shown = Math.max(1, doors);
  return TAB_BAR + shown * DOOR_HEIGHT + (shown - 1) * SEAM;
}

/** The corner radius the doors and the tab bar take from the card; never rounder than a pill. */
export function doorRadius(radiusPx: number): number {
  return Math.min(Math.max(radiusPx, 0) || 0, DOOR_HEIGHT / 2);
}
