import { describe, expect, it } from "vitest";
import { PREVIEW_STATE, noticeState, poseForStatusCode, trackerState } from "../src/tracker-state";

import type { Parcel } from "../src/parcels";

const parcel = (code: string, fields: Partial<Parcel> = {}): Parcel => ({
  Number: "20450000000001",
  StatusCode: code,
  Status: "",
  WarehouseRecipient: "",
  ScheduledDeliveryDate: "",
  Sender: "",
  Description: "",
  Delivered: false,
  ...fields,
});

describe("poseForStatusCode", () => {
  it("maps a created parcel", () => {
    expect(poseForStatusCode("1")).toEqual({ stage: 0, progress: 15, isArrived: false });
  });

  it.each([4, 5, 6, 41, 101])("maps %i to in transit", (code) => {
    expect(poseForStatusCode(String(code))).toEqual({ stage: 1, progress: 55, isArrived: false });
  });

  it.each([7, 8])("maps %i to arrived", (code) => {
    expect(poseForStatusCode(code)).toEqual({ stage: 2, progress: 90, isArrived: true });
  });

  it.each([9, 10, 11])("maps %i to delivered", (code) => {
    expect(poseForStatusCode(String(code))).toEqual({ stage: 3, progress: 100, isArrived: false });
  });

  it.each(["2", "3", "102", "111", "abc", "7.5", null])("treats %s as an issue", (code) => {
    expect(poseForStatusCode(code)).toEqual({ stage: 4, progress: 0, isArrived: false });
  });
});

describe("trackerState", () => {
  it("shows the preview when there is no parcel", () => {
    expect(trackerState(undefined)).toBe(PREVIEW_STATE);
  });

  it("uses the parcel's status text, date first while on the way", () => {
    const state = trackerState(
      parcel("5", {
        Status: "Відправлення прямує до міста Київ",
        ScheduledDeliveryDate: "2026-12-02 00:00:00",
        WarehouseRecipient: "Відділення №12",
      }),
    );
    expect(state).toEqual({
      stage: 1,
      progress: 55,
      isArrived: false,
      statusLabel: "Відправлення прямує до міста Київ",
      etaLabel: "02.12 · Відділення №12",
      title: "NOVA POSHTA",
      number: "20450000000001",
    });
  });

  it("puts the branch first once the parcel has arrived", () => {
    const state = trackerState(
      parcel("7", { Status: "Прибув на відділення", ScheduledDeliveryDate: "02-12-2026 14:30:00", WarehouseRecipient: "Поштомат №5501" }),
    );
    expect(state.isArrived).toBe(true);
    expect(state.etaLabel).toBe("Поштомат №5501 · 02-12-2026 14:30:00");
  });

  it.each([
    ["2026-12-03 18:00:00", "03.12 18:00"],
    ["2026-12-03 00:00:00", "03.12"],
    ["2026-12-03", "03.12"],
    ["завтра", "завтра"],
    ["", ""],
  ])("shows the expected date %j as %j", (raw, shown) => {
    expect(trackerState(parcel("5", { ScheduledDeliveryDate: raw })).etaLabel).toBe(shown);
  });

  it("falls back to a stage label and an empty subtitle", () => {
    expect(trackerState(parcel("9"))).toMatchObject({ stage: 3, statusLabel: "Delivered", etaLabel: "" });
    expect(trackerState(parcel("103"))).toMatchObject({ stage: 4, statusLabel: "Needs attention" });
  });

  it("puts the sender and contents in the header, upper-cased", () => {
    const state = trackerState(parcel("5", { Sender: "Коваль Іван", Description: "навушники" }));
    expect(state.title).toBe("КОВАЛЬ ІВАН · НАВУШНИКИ");
    expect(state.number).toBe("20450000000001");
  });

  it("previews with the brand name and no number", () => {
    expect(PREVIEW_STATE).toMatchObject({ title: "NOVA POSHTA", number: "", stage: 1 });
  });
});

describe("noticeState", () => {
  it("is an empty track for 'no parcels'", () => {
    expect(noticeState("empty", "Посилок у дорозі немає", "Оновлено о 19:15")).toEqual({
      stage: 5,
      progress: 0,
      isArrived: false,
      statusLabel: "Посилок у дорозі немає",
      etaLabel: "Оновлено о 19:15",
      title: "NOVA POSHTA",
      number: "",
    });
  });

  it("is the issue badge when Nova Poshta cannot be reached", () => {
    expect(noticeState("unreachable", "Can't reach Nova Poshta")).toMatchObject({ stage: 4, progress: 0, etaLabel: "" });
  });
});
