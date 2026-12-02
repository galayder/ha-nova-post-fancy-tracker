import { describe, expect, it } from "vitest";
import { COMPACT_DOOR_HEIGHT, DOOR_HEIGHT, SEAM, TAB_BAR, cardHeight, doorHeight, doorRadius } from "../src/card-layout";

describe("cardHeight", () => {
  it("is the tab bar and the door, when there is one", () => {
    expect(cardHeight([1])).toBe(TAB_BAR + DOOR_HEIGHT);
  });

  it("shows the first door whole and a fifth of the second, however many follow: the rest is scrolled to", () => {
    expect(cardHeight([1, 2])).toBe(TAB_BAR + DOOR_HEIGHT + SEAM + 30);
    expect(cardHeight([1, 2, 3])).toBe(cardHeight([1, 2]));
    expect(cardHeight([2, 1, 0, 3])).toBe(238); // the artboard as authored: four sample doors
  });

  it("is compact for the door that says there are no parcels: two lines of text, no header and no track", () => {
    expect(doorHeight(5)).toBe(COMPACT_DOOR_HEIGHT);
    expect(cardHeight([5])).toBe(TAB_BAR + COMPACT_DOOR_HEIGHT);
    expect(cardHeight([5])).toBe(124); // as the scene lays it out: 50 + 16 + 26 + 2 + 18 + 12
    expect(COMPACT_DOOR_HEIGHT).toBeLessThan(DOOR_HEIGHT);
  });

  it("is a full door for every other view, a notice with a warning included", () => {
    for (const stage of [0, 1, 2, 3, 4]) expect(doorHeight(stage)).toBe(DOOR_HEIGHT);
  });

  it("still holds one door when given none", () => {
    expect(cardHeight([])).toBe(TAB_BAR + DOOR_HEIGHT);
  });
});

describe("doorRadius", () => {
  it("is the card's radius: the artboard is laid out in pixels", () => {
    expect(doorRadius(12)).toBe(12);
    expect(doorRadius(0)).toBe(0);
  });

  it("is never rounder than a pill, nor negative", () => {
    expect(doorRadius(500)).toBe(DOOR_HEIGHT / 2);
    expect(doorRadius(-4)).toBe(0);
    expect(doorRadius(Number.NaN)).toBe(0);
  });
});
