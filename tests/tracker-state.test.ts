import { describe, expect, it } from "vitest";
import { PREVIEW_STATE, poseForStatusCode, trackerState } from "../src/tracker-state";

const entity = (state: string, attributes: Record<string, unknown> = {}) => ({
  entity_id: "sensor.nova_poshta_parcel",
  state,
  attributes,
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
  it("shows the preview when the entity is missing or unavailable", () => {
    expect(trackerState(undefined)).toBe(PREVIEW_STATE);
    expect(trackerState(entity("unavailable"))).toBe(PREVIEW_STATE);
    expect(trackerState(entity("unknown"))).toBe(PREVIEW_STATE);
  });

  it("uses the sensor's status text, date first while on the way", () => {
    const state = trackerState(
      entity("5", {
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
      etaLabel: "2026-12-02 · Відділення №12",
    });
  });

  it("puts the branch first once the parcel has arrived", () => {
    const state = trackerState(
      entity("7", { Status: "Прибув на відділення", ScheduledDeliveryDate: "02-12-2026 14:30:00", WarehouseRecipient: "Поштомат №5501" }),
    );
    expect(state.isArrived).toBe(true);
    expect(state.etaLabel).toBe("Поштомат №5501 · 02-12-2026 14:30:00");
  });

  it("falls back to a stage label and an empty subtitle", () => {
    expect(trackerState(entity("9"))).toMatchObject({ stage: 3, statusLabel: "Delivered", etaLabel: "" });
    expect(trackerState(entity("103"))).toMatchObject({ stage: 4, statusLabel: "Needs attention" });
  });
});
