import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { startServer } from "./app";
import type { Config } from "./utils/config";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "peachytimer-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const config = (dataFile?: string): Config => ({
  port: 0,
  logLevel: "error",
  corsOrigins: [],
  roomTtlMs: 60_000,
  maxRooms: 100,
  roomsPerIpPerHour: 100,
  trustProxy: false,
  dataFile,
});

describe("startServer with a data file", () => {
  it("keeps rooms, their timers and their tokens across a restart", async () => {
    const dataFile = path.join(dir, "rooms.json");
    const first = await startServer(config(dataFile), 0);
    const { room, controlToken } = first.store.create();
    first.store.apply(room.code, { type: "start" });
    await first.stop();

    const second = await startServer(config(dataFile), 0);
    try {
      expect(second.store.get(room.code)).toMatchObject({ status: "running", startedAt: expect.any(Number) });
      expect(second.store.canControl(room.code, controlToken)).toBe(true);
    } finally {
      await second.stop();
    }
  });

  it("keeps rooms in memory only without one", async () => {
    const first = await startServer(config(), 0);
    const { room } = first.store.create();
    await first.stop();
    const second = await startServer(config(), 0);
    expect(second.store.get(room.code)).toBeUndefined();
    await second.stop();
  });
});
