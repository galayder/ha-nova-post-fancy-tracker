import { describe, expect, it } from "vitest";
import { DOOR_HEIGHT, SEAM, TAB_BAR, cardHeight, doorRadius } from "../src/card-layout";

describe("cardHeight", () => {
  it("is the tab bar and the doors with a seam between them", () => {
    expect(cardHeight(3)).toBe(TAB_BAR + 3 * DOOR_HEIGHT + 2 * SEAM);
    expect(cardHeight(4)).toBe(836); // the artboard as authored: four sample doors
  });

  it("still holds one door when a tab is empty", () => {
    expect(cardHeight(0)).toBe(TAB_BAR + DOOR_HEIGHT);
    expect(cardHeight(1)).toBe(TAB_BAR + DOOR_HEIGHT);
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
