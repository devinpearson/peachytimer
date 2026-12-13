import { describe, expect, it } from "@jest/globals";
import { loadConfig } from "./config";

describe("loadConfig", () => {
  it("defaults the room limits and trusts no proxy", () => {
    const config = loadConfig({});
    expect(config.maxRooms).toBe(1000);
    expect(config.roomsPerIpPerHour).toBe(120);
    expect(config.trustProxy).toBe(false);
  });

  it("reads TRUST_PROXY as a flag, a hop count or addresses", () => {
    expect(loadConfig({ TRUST_PROXY: "true" }).trustProxy).toBe(true);
    expect(loadConfig({ TRUST_PROXY: "1" }).trustProxy).toBe(1);
    expect(loadConfig({ TRUST_PROXY: " loopback " }).trustProxy).toBe("loopback");
    expect(loadConfig({ TRUST_PROXY: "" }).trustProxy).toBe(false);
  });

  it("rejects limits that aren't positive whole numbers", () => {
    expect(() => loadConfig({ MAX_ROOMS: "0" })).toThrow();
    expect(() => loadConfig({ ROOMS_PER_IP_PER_HOUR: "2.5" })).toThrow();
  });
});

describe("DATA_FILE", () => {
  it("is off unless set", () => {
    expect(loadConfig({}).dataFile).toBeUndefined();
    expect(loadConfig({ DATA_FILE: "  " }).dataFile).toBeUndefined();
    expect(loadConfig({ DATA_FILE: "/data/rooms.json" }).dataFile).toBe("/data/rooms.json");
  });
});
