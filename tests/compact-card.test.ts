import { describe, expect, it } from "vitest";
import { BRIEF_GRID } from "../src/card-layout";
import { compactCardStyles } from "../src/compact-card-styles";
import { isBackdropClick } from "../src/popup";

describe("the compact card on a sections dashboard", () => {
  it("does not pin its height to a number of rows: a row is lower than the card", () => {
    expect(BRIEF_GRID).toEqual({ columns: 12, min_columns: 6 });
    expect(BRIEF_GRID).not.toHaveProperty("rows");
  });
});

describe("the compact card's focus ring", () => {
  const focus = /\.brief\.opens:focus-visible\s*\{([^}]*)\}/.exec(compactCardStyles.cssText)?.[1] ?? "";

  it("is an outline drawn over the canvas, not a shadow under it", () => {
    expect(focus).toMatch(/outline:\s*2px solid/);
    expect(focus).toMatch(/outline-offset:\s*-2px/);
    expect(focus).not.toMatch(/box-shadow/);
  });
});

describe("isBackdropClick", () => {
  const dialog = {} as EventTarget;
  const inside = {} as EventTarget;

  it("is a press and a release both on the dialog itself", () => {
    expect(isBackdropClick(dialog, dialog, dialog)).toBe(true);
  });

  it("is not a drag that began inside the tracker and ended on the backdrop", () => {
    expect(isBackdropClick(inside, dialog, dialog)).toBe(false);
  });

  it("is not a click on what the dialog holds", () => {
    expect(isBackdropClick(inside, inside, dialog)).toBe(false);
    expect(isBackdropClick(dialog, inside, dialog)).toBe(false);
  });

  it("is not a click with no press before it", () => {
    expect(isBackdropClick(null, dialog, dialog)).toBe(false);
  });
});
