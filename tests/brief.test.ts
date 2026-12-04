import { describe, expect, it } from "vitest";
import { briefFor, briefLabel, shortStatus } from "../src/brief";
import type { Parcel, ParcelList } from "../src/parcels";
import { PREVIEW_STATE, trackerState } from "../src/tracker-state";

const parcel = (extra: Partial<Parcel> = {}): Parcel => ({
  Number: "20450000000001",
  StatusCode: "5",
  Status: "",
  WarehouseRecipient: "",
  ScheduledDeliveryDate: "",
  Sender: "",
  Description: "",
  Recipient: "",
  Delivered: false,
  ...extra,
});

describe("shortStatus", () => {
  it("names the stage, and the courier for code 101", () => {
    expect(["1", "5", "101", "7", "8", "9", "102"].map((StatusCode) => shortStatus(parcel({ StatusCode })))).toEqual([
      "Created",
      "In transit",
      "With courier",
      "Ready for pickup",
      "Ready for pickup",
      "Delivered",
      "Needs attention",
    ]);
  });
});

describe("briefFor", () => {
  it("shows the first incoming parcel and counts both lists", () => {
    const list: ParcelList = {
      source: "ok",
      parcels: [parcel({ StatusCode: "7", Sender: "Rozetka", Description: "Навушники", WarehouseRecipient: "Поштомат №3214" })],
      outgoing: [parcel({ Number: "20450000000002" }), parcel({ Number: "20450000000003" })],
    };
    const brief = briefFor(list);
    expect(brief).toMatchObject({ status: "Ready for pickup", total: "3 parcels", stage: 2, progress: 100, tab: "incoming", opens: true });
    expect(brief.title).toBe(trackerState(list.parcels[0], "incoming").title);
    expect(brief.detail).toBe(trackerState(list.parcels[0], "incoming").etaLabel);
  });

  it("shows the first outgoing parcel when nothing is incoming, and opens on that tab", () => {
    const list: ParcelList = { source: "ok", parcels: [], outgoing: [parcel({ StatusCode: "5" })] };
    expect(briefFor(list)).toMatchObject({ status: "In transit", total: "1 parcel", tab: "outgoing", opens: true });
  });

  it("says there are no parcels, without a total, and still opens", () => {
    expect(briefFor({ source: "ok", parcels: [], outgoing: [] })).toEqual({
      title: "NOVA POSHTA",
      status: "",
      detail: "No parcels on the way",
      total: "",
      stage: 5,
      progress: 0,
      tab: "incoming",
      opens: true,
    });
  });

  it("warns when Nova Poshta cannot be reached, and still opens", () => {
    expect(briefFor({ source: "unreachable", parcels: [], outgoing: [] })).toMatchObject({
      title: "NOVA POSHTA",
      detail: "Can't reach Nova Poshta",
      stage: 4,
      opens: true,
      total: "",
    });
  });

  it("is a preview that does not open before an account is connected", () => {
    expect(briefFor({ source: "none", parcels: [], outgoing: [] })).toMatchObject({
      title: "NOVA POSHTA",
      detail: PREVIEW_STATE.etaLabel,
      stage: 5,
      opens: false,
      total: "",
    });
  });
});

describe("briefLabel", () => {
  it("reads as one line for a screen reader, skipping empty parts", () => {
    expect(
      briefLabel({ title: "ROZETKA · НАВУШНИКИ", status: "Ready for pickup", detail: "Поштомат №3214", total: "3 parcels", stage: 2, progress: 100, tab: "incoming", opens: true }),
    ).toBe("ROZETKA · НАВУШНИКИ, Ready for pickup, Поштомат №3214, 3 parcels");
    expect(
      briefLabel({ title: "NOVA POSHTA", status: "", detail: "No parcels on the way", total: "", stage: 5, progress: 0, tab: "incoming", opens: true }),
    ).toBe("NOVA POSHTA, No parcels on the way");
  });
});
