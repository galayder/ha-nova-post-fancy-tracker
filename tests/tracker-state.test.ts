import { describe, expect, it } from "vitest";
import { PREVIEW_STATE, noticeState, placeFor, poseForStatusCode, trackerState } from "../src/tracker-state";

import type { Parcel } from "../src/parcels";
import type { HomeAssistant } from "../src/types";

const parcel = (code: string, fields: Partial<Parcel> = {}): Parcel => ({
  Number: "20450000000001",
  StatusCode: code,
  Status: "",
  WarehouseRecipient: "",
  ScheduledDeliveryDate: "",
  Sender: "",
  Description: "",
  Recipient: "",
  Delivered: false,
  ...fields,
});

describe("poseForStatusCode", () => {
  it("maps a created parcel to the view without a track", () => {
    expect(poseForStatusCode("1")).toEqual({ stage: 0, progress: 0, isArrived: false });
  });

  it.each([
    [4, 12], // in the sender's city
    [41, 12],
    [5, 50], // on the road
    [6, 78], // in the recipient's city
    [101, 84], // with the courier
  ])("puts the truck of code %i at %i%% of the track", (code, progress) => {
    expect(poseForStatusCode(String(code))).toEqual({ stage: 1, progress, isArrived: false });
  });

  it("moves the truck forward with every step of the way", () => {
    const along = [4, 5, 6, 101, 7].map((code) => poseForStatusCode(code).progress);
    expect(along).toEqual([...along].sort((a, b) => a - b));
    expect(new Set(along).size).toBe(along.length);
  });

  it.each([7, 8])("maps %i to arrived, at the end of the track", (code) => {
    expect(poseForStatusCode(code)).toEqual({ stage: 2, progress: 100, isArrived: true });
  });

  it.each([9, 10, 11])("maps %i to delivered", (code) => {
    expect(poseForStatusCode(String(code))).toEqual({ stage: 3, progress: 100, isArrived: false });
  });

  it.each(["2", "3", "102", "111", "abc", "7.5", null])("treats %s as an issue", (code) => {
    expect(poseForStatusCode(code)).toEqual({ stage: 4, progress: 0, isArrived: false });
  });
});

describe("placeFor", () => {
  it("is a branch unless something says otherwise", () => {
    expect(placeFor(parcel("5", { WarehouseRecipient: "Відділення №12: вул. Хрещатик, 1" }))).toBe(0);
    expect(placeFor(parcel("5"))).toBe(0);
    expect(placeFor(parcel("7"))).toBe(0);
  });

  it("is a parcel locker when the parcel waits in one", () => {
    expect(placeFor(parcel("8"))).toBe(1);
  });

  it.each(["Поштомат №3214", "поштомат \"Нова Пошта\" №5501", "Почтомат №7", "Postomat 12", "Parcel locker 4"])(
    "is a parcel locker when the destination is %s",
    (warehouse) => {
      expect(placeFor(parcel("5", { WarehouseRecipient: warehouse }))).toBe(1);
      expect(placeFor(parcel("9", { WarehouseRecipient: warehouse }))).toBe(1);
    },
  );

  it("is a house while the courier carries the parcel", () => {
    expect(placeFor(parcel("101", { WarehouseRecipient: "Поштомат №3214" }))).toBe(2);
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
      progress: 50,
      isArrived: false,
      place: 0,
      hint: "",
      statusLabel: "Відправлення прямує до міста Київ",
      etaLabel: "02.12 · Відділення №12",
      title: "NOVA POSHTA",
      number: "20 4500 0000 0001",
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
    expect(state.number).toBe("20 4500 0000 0001");
  });

  it("titles an outgoing parcel by its recipient", () => {
    const sent = parcel("5", { Sender: "Я", Recipient: "Олена", Description: "Книги" });
    expect(trackerState(sent, "outgoing").title).toBe("ОЛЕНА · КНИГИ");
    expect(trackerState(sent).title).toBe("Я · КНИГИ");
  });

  it.each([
    ["20450000000001", "20 4500 0000 0001"],
    ["59000123456789", "59 0001 2345 6789"],
    [" 20450000000001 ", "20 4500 0000 0001"],
    ["2045000000000", "2045000000000"], // not a 14-digit number: left as it is
    ["AB123456789UA", "AB123456789UA"],
    ["", ""],
  ])("shows the number %j as %j", (raw, shown) => {
    expect(trackerState(parcel("5", { Number: raw })).number).toBe(shown);
  });

  it("shows where the parcel is handed over", () => {
    expect(trackerState(parcel("8")).place).toBe(1);
    expect(trackerState(parcel("101")).place).toBe(2);
  });

  it("advises on a created parcel, by direction and language", () => {
    const created = parcel("1");
    expect(trackerState(created).hint).toBe("Waiting for the sender to hand the parcel over");
    expect(trackerState(created, "outgoing").hint).toBe("Hand the parcel over at a branch or a parcel locker");
    expect(trackerState(created, "incoming", { language: "uk" } as HomeAssistant).hint).toBe("Очікує, поки відправник передасть посилку");
  });

  it("advises on a parcel that needs attention, and on nothing else", () => {
    expect(trackerState(parcel("103")).hint).toBe("Check the details in the Nova Poshta app");
    expect(trackerState(parcel("5")).hint).toBe("");
    expect(trackerState(parcel("9")).hint).toBe("");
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
      place: 0,
      hint: "",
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
