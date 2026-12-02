import { describe, expect, it } from "vitest";
import { doorsFor } from "../src/doors";
import type { Parcel, ParcelList } from "../src/parcels";
import { PREVIEW_STATE } from "../src/tracker-state";

const parcel = (number: string, extra: Partial<Parcel> = {}): Parcel => ({
  Number: number,
  StatusCode: "5",
  Status: "Прямує",
  WarehouseRecipient: "",
  ScheduledDeliveryDate: "",
  Sender: "",
  Description: "",
  Recipient: "",
  Delivered: false,
  ...extra,
});

const list = (parcels: Parcel[], outgoing: Parcel[] = []): ParcelList => ({ source: "ok", parcels, outgoing });
const keys = (doors: { key: string }[]) => doors.map((door) => door.key);

describe("doorsFor", () => {
  it("is one door per parcel of the tab, keyed by number", () => {
    const both = list([parcel("1"), parcel("2")], [parcel("3", { Recipient: "Олена" })]);
    expect(keys(doorsFor(both, "incoming", 3, undefined).doors)).toEqual(["1", "2"]);
    const sent = doorsFor(both, "outgoing", 3, undefined);
    expect(keys(sent.doors)).toEqual(["3"]);
    expect(sent.doors[0].state.title).toBe("ОЛЕНА");
  });

  it("keys a door by the parcel's number as Nova Poshta gives it, not as shown", () => {
    const door = doorsFor(list([parcel("20450000000001")]), "incoming", 3, undefined).doors[0];
    expect(door.key).toBe("20450000000001");
    expect(door.state.number).toBe("20 4500 0000 0001");
  });

  it("shows at most `max` doors and counts the rest of that tab", () => {
    const both = list([parcel("1"), parcel("2"), parcel("3")], [parcel("4")]);
    const incoming = doorsFor(both, "incoming", 2, undefined);
    expect(keys(incoming.doors)).toEqual(["1", "2"]);
    expect(incoming.more).toBe(1);
    expect(incoming.total).toBe(3);
    expect(doorsFor(both, "outgoing", 2, undefined).more).toBe(0);
  });

  it("is a 'no parcels' door for an empty tab, worded per tab", () => {
    const incoming = doorsFor(list([]), "incoming", 3, undefined);
    expect(incoming.doors).toHaveLength(1);
    expect(incoming.doors[0].state).toMatchObject({ stage: 5, statusLabel: "No parcels on the way" });
    expect(incoming.total).toBe(0);
    expect(doorsFor(list([]), "outgoing", 3, undefined).doors[0].state.statusLabel).toBe("No parcels sent");
  });

  it("is the 'can't reach' door in both tabs when Nova Poshta is unreachable", () => {
    const down: ParcelList = { source: "unreachable", parcels: [], outgoing: [] };
    for (const tab of ["incoming", "outgoing"] as const) {
      expect(doorsFor(down, tab, 3, undefined).doors[0].state).toMatchObject({ stage: 4, statusLabel: "Can't reach Nova Poshta" });
    }
  });

  it("is the preview door before any account is connected", () => {
    const none: ParcelList = { source: "none", parcels: [], outgoing: [] };
    expect(doorsFor(none, "incoming", 3, undefined).doors[0].state).toEqual(PREVIEW_STATE);
  });

  it("never gives a parcel the key of a notice door", () => {
    const notice = doorsFor(list([]), "incoming", 3, undefined).doors[0].key;
    expect(/^\d/.test(notice)).toBe(false);
  });
});
