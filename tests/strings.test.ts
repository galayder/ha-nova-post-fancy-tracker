import { describe, expect, it } from "vitest";
import { parcelCount } from "../src/strings";
import type { HomeAssistant } from "../src/types";

const uk = { states: {}, language: "uk" } as HomeAssistant;

describe("parcelCount", () => {
  it("is singular for one and plural otherwise in English", () => {
    expect(parcelCount(undefined, 1)).toBe("1 parcel");
    expect(parcelCount(undefined, 3)).toBe("3 parcels");
  });

  it("follows the Ukrainian plural forms", () => {
    expect([1, 2, 5, 11, 12, 14, 21, 22, 25].map((n) => parcelCount(uk, n))).toEqual([
      "1 посилка",
      "2 посилки",
      "5 посилок",
      "11 посилок",
      "12 посилок",
      "14 посилок",
      "21 посилка",
      "22 посилки",
      "25 посилок",
    ]);
  });
});
