import { describe, expect, it } from "vitest";
import { accountSensors, collectParcels, maxParcels, parcelTitle, sourcesChanged, type Parcel } from "../src/parcels";
import { tabLabel, text } from "../src/strings";
import type { HomeAssistant } from "../src/types";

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

/** A hass with sensors; `parcels` undefined makes the sensor unavailable. */
function hassWith(sensors: Record<string, unknown[] | undefined>, others: string[] = []): HomeAssistant {
  const hass: HomeAssistant = { states: {}, entities: {} };
  for (const [id, parcels] of Object.entries(sensors)) {
    hass.entities![id] = { platform: "nova_post_fancy_tracker" };
    hass.states[id] =
      parcels === undefined
        ? { entity_id: id, state: "unavailable", attributes: {} }
        : { entity_id: id, state: String(parcels.length), attributes: { parcels } };
  }
  for (const id of others) {
    hass.entities![id] = { platform: "rest" };
    hass.states[id] = { entity_id: id, state: "1", attributes: { parcels: [parcel("999")] } };
  }
  return hass;
}

const numbers = (list: { parcels: Parcel[] }) => list.parcels.map((p) => p.Number);

describe("accountSensors", () => {
  it("finds only this integration's sensors", () => {
    const hass = hassWith({ "sensor.b_parcels": [], "sensor.a_parcels": [] }, ["sensor.other"]);
    expect(accountSensors(hass)).toEqual(["sensor.a_parcels", "sensor.b_parcels"]);
  });

  it("ignores non-sensor entities and a hass without a registry", () => {
    const hass = hassWith({ "sensor.a_parcels": [] });
    hass.entities!["button.a_refresh"] = { platform: "nova_post_fancy_tracker" };
    expect(accountSensors(hass)).toEqual(["sensor.a_parcels"]);
    expect(accountSensors({ states: {} })).toEqual([]);
  });
});

describe("collectParcels", () => {
  it("reports no source without sensors", () => {
    expect(collectParcels(undefined)).toEqual({ source: "none", parcels: [], outgoing: [] });
    expect(collectParcels(hassWith({}, ["sensor.other"]))).toEqual({ source: "none", parcels: [], outgoing: [] });
    expect(collectParcels(hassWith({}), "sensor.missing")).toEqual({ source: "none", parcels: [], outgoing: [] });
  });

  it("reports unreachable when every sensor is unavailable", () => {
    expect(collectParcels(hassWith({ "sensor.a": undefined, "sensor.b": undefined }))).toEqual({
      source: "unreachable",
      parcels: [],
      outgoing: [],
    });
    const hass = hassWith({ "sensor.a": undefined });
    hass.states["sensor.a"].state = "unknown";
    expect(collectParcels(hass).source).toBe("unreachable");
  });

  it("uses the reachable account when another one is down", () => {
    const list = collectParcels(hassWith({ "sensor.a": undefined, "sensor.b": [parcel("1")] }));
    expect(list.source).toBe("ok");
    expect(numbers(list)).toEqual(["1"]);
  });

  it("reports an empty account as ok with no parcels", () => {
    expect(collectParcels(hassWith({ "sensor.a": [] }))).toEqual({ source: "ok", parcels: [], outgoing: [] });
  });

  it("merges two accounts and shows a shared parcel once", () => {
    const hass = hassWith({
      "sensor.a": [parcel("1", { Sender: "from a" }), parcel("2")],
      "sensor.b": [parcel("1", { Sender: "from b" }), parcel("3")],
    });
    const list = collectParcels(hass);
    expect(numbers(list)).toEqual(["1", "2", "3"]);
    expect(list.parcels[0].Sender).toBe("from a");
  });

  it("sorts pickup first, then by date, delivered last", () => {
    const hass = hassWith({
      "sensor.a": [
        parcel("5", { StatusCode: "9", Delivered: true, ScheduledDeliveryDate: "2026-12-01 10:00:00" }),
        parcel("4"),
        parcel("3", { ScheduledDeliveryDate: "2026-12-04 12:00:00" }),
      ],
      "sensor.b": [
        parcel("2", { ScheduledDeliveryDate: "2026-12-02 12:00:00" }),
        parcel("1", { StatusCode: "7", ScheduledDeliveryDate: "2026-12-05 12:00:00" }),
      ],
    });
    expect(numbers(collectParcels(hass))).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("limits to the given account", () => {
    const hass = hassWith({ "sensor.a": [parcel("1")], "sensor.b": [parcel("2")] });
    expect(numbers(collectParcels(hass, "sensor.b"))).toEqual(["2"]);
  });

  it.each([["x"], [null], [{ a: 1 }], [undefined]])("ignores a malformed parcels attribute: %j", (value) => {
    const hass = hassWith({ "sensor.a": [] });
    hass.states["sensor.a"].attributes.parcels = value;
    expect(collectParcels(hass)).toEqual({ source: "ok", parcels: [], outgoing: [] });
  });

  it("skips malformed items and fills in missing fields", () => {
    const hass = hassWith({ "sensor.a": [{}, null, "x", { Number: 5 }, { Number: "1", Status: 7, Delivered: "yes" }] });
    expect(collectParcels(hass).parcels).toEqual([parcel("1", { StatusCode: "", Status: "" })]);
  });
});

describe("parcelTitle", () => {
  it("joins sender and contents", () => {
    expect(parcelTitle(parcel("1", { Sender: "Rozetka", Description: "Навушники" }))).toBe("Rozetka · Навушники");
    expect(parcelTitle(parcel("1", { Sender: "Rozetka" }))).toBe("Rozetka");
    expect(parcelTitle(parcel("1", { Description: "Навушники" }))).toBe("Навушники");
    expect(parcelTitle(parcel("1"))).toBe("Nova Poshta");
  });
});

describe("maxParcels", () => {
  it.each([
    [undefined, 3],
    [0, 1],
    [-4, 1],
    [50, 8],
    [2.7, 2],
    ["x", 3],
    [Number.NaN, 3],
    [5, 5],
  ])("clamps %s to %i", (value, expected) => {
    expect(maxParcels({ max_parcels: value as number })).toBe(expected);
  });
});

describe("text", () => {
  it("speaks Ukrainian to a Ukrainian interface and English otherwise", () => {
    expect(text({ states: {}, language: "uk" }, "empty")).toBe("Посилок у дорозі немає");
    expect(text({ states: {}, language: "en-GB" }, "empty")).toBe("No parcels on the way");
    expect(text(undefined, "unreachable")).toBe("Can't reach Nova Poshta");
    expect(text({ states: {}, language: "uk" }, "unreachable")).toBe("Немає зв'язку з Новою поштою");
    expect(text({ states: {}, language: "de" }, "more", 2)).toBe("+2 more");
    expect(text({ states: {}, language: "uk" }, "more", 2)).toBe("ще 2");
  });
});

import { lastRefresh, sourceIds } from "../src/parcels";

describe("sourceIds", () => {
  it("is the configured account, or every connected one", () => {
    const hass = hassWith({ "sensor.b": [], "sensor.a": [] }, ["sensor.other"]);
    expect(sourceIds(hass)).toEqual(["sensor.a", "sensor.b"]);
    expect(sourceIds(hass, "sensor.b")).toEqual(["sensor.b"]);
    expect(sourceIds(hass, "sensor.missing")).toEqual([]);
    expect(sourceIds(undefined)).toEqual([]);
  });
});

describe("lastRefresh", () => {
  it("is the newest report among the reachable accounts", () => {
    const hass = hassWith({ "sensor.a": [], "sensor.b": [], "sensor.c": undefined });
    hass.states["sensor.a"].last_updated = "2026-12-01T10:00:00+00:00";
    hass.states["sensor.a"].last_reported = "2026-12-01T10:30:00+00:00";
    hass.states["sensor.b"].last_updated = "2026-12-01T10:15:00+00:00";
    hass.states["sensor.c"].last_updated = "2026-12-01T11:00:00+00:00";
    expect(lastRefresh(hass)?.toISOString()).toBe("2026-12-01T10:30:00.000Z");
    expect(lastRefresh(hass, "sensor.b")?.toISOString()).toBe("2026-12-01T10:15:00.000Z");
  });

  it("is unknown without a usable time", () => {
    expect(lastRefresh(hassWith({ "sensor.a": [] }))).toBeUndefined();
    const hass = hassWith({ "sensor.a": [] });
    hass.states["sensor.a"].last_updated = "nonsense";
    expect(lastRefresh(hass)).toBeUndefined();
    expect(lastRefresh(hassWith({ "sensor.a": undefined }))).toBeUndefined();
  });
});

describe("refresh text", () => {
  it("is localised", () => {
    expect(text({ states: {}, language: "uk" }, "refresh")).toBe("Оновити");
    expect(text(undefined, "refresh")).toBe("Refresh");
    expect(text({ states: {}, language: "uk" }, "updated", "19:15")).toBe("Оновлено о 19:15");
    expect(text({ states: {}, language: "en" }, "updated", "19:15")).toBe("Updated 19:15");
  });
});

describe("outgoing parcels", () => {
  /** One account whose sensor lists `incoming` and `outgoing`. */
  const hassBoth = (incoming: unknown[], outgoing?: unknown[]): HomeAssistant => {
    const hass = hassWith({ "sensor.a_parcels": incoming });
    if (outgoing) hass.states["sensor.a_parcels"].attributes.outgoing = outgoing;
    return hass;
  };

  it("are read from the sensors' outgoing attribute", () => {
    const list = collectParcels(hassBoth([parcel("1")], [parcel("3"), parcel("2", { Recipient: "Олена" })]));
    expect(numbers(list)).toEqual(["1"]);
    expect(list.outgoing.map((p) => p.Number)).toEqual(["2", "3"]);
    expect(list.outgoing[0].Recipient).toBe("Олена");
  });

  it("are empty when the sensor has no such attribute", () => {
    expect(collectParcels(hassBoth([parcel("1")])).outgoing).toEqual([]);
    expect(collectParcels(undefined).outgoing).toEqual([]);
  });

  it("leave out a number that is also incoming", () => {
    const list = collectParcels(hassBoth([parcel("1")], [parcel("1"), parcel("2")]));
    expect(list.outgoing.map((p) => p.Number)).toEqual(["2"]);
  });

  it("are titled by the recipient", () => {
    const sent = parcel("1", { Sender: "Я", Recipient: "Олена", Description: "Книги" });
    expect(parcelTitle(sent, "outgoing")).toBe("Олена · Книги");
    expect(parcelTitle(sent)).toBe("Я · Книги");
  });
});

describe("tabLabel", () => {
  const hass = (language: string) => ({ states: {}, language }) as HomeAssistant;

  it("names the tab and counts its parcels", () => {
    expect(tabLabel(hass("uk"), "incoming", 3)).toBe("Вхідні · 3");
    expect(tabLabel(hass("en"), "outgoing", 12)).toBe("Outgoing · 12");
  });

  it("drops the count of an empty tab", () => {
    expect(tabLabel(hass("en"), "outgoing", 0)).toBe("Outgoing");
    expect(tabLabel(hass("uk"), "outgoing", 0)).toBe("Вихідні");
  });
});

describe("sourcesChanged", () => {
  it("is false when another entity changed and true when an account's sensor did", () => {
    const before = hassWith({ "sensor.a_parcels": [parcel("1")] });
    const unrelated = { ...before, states: { ...before.states, "light.kitchen": { entity_id: "light.kitchen", state: "on", attributes: {} } } };
    const changed = { ...before, states: { ...before.states, "sensor.a_parcels": { ...before.states["sensor.a_parcels"] } } };
    expect(sourcesChanged(before, unrelated)).toBe(false);
    expect(sourcesChanged(before, changed)).toBe(true);
    expect(sourcesChanged(undefined, before)).toBe(true);
  });

  it("looks only at the named entity when there is one", () => {
    const before = hassWith({ "sensor.a_parcels": [parcel("1")], "sensor.b_parcels": [] });
    const other = { ...before, states: { ...before.states, "sensor.b_parcels": { ...before.states["sensor.b_parcels"] } } };
    expect(sourcesChanged(before, other, "sensor.a_parcels")).toBe(false);
    expect(sourcesChanged(before, other)).toBe(true);
  });
});
