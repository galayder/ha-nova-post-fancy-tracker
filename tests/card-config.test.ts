import { describe, expect, it } from "vitest";
import { checkConfig } from "../src/card-config";

describe("checkConfig", () => {
  it("returns a copy of a valid config", () => {
    const config = { type: "custom:x", entity: "sensor.a", name: "Parcels", max_parcels: 2 };
    expect(checkConfig(config)).toEqual(config);
    expect(checkConfig(config)).not.toBe(config);
  });

  it("rejects what is not a config, and wrong types, with the card's messages", () => {
    expect(() => checkConfig(undefined)).toThrow("Invalid configuration");
    expect(() => checkConfig({ type: "x", entity: 5 })).toThrow("'entity' must be an entity id");
    expect(() => checkConfig({ type: "x", name: 5 })).toThrow("'name' must be text");
    expect(() => checkConfig({ type: "x", max_parcels: "3" })).toThrow("'max_parcels' must be a number");
  });
});
