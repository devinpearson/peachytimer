import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { RoomStore } from "../domain/roomStore";
import { RoomFile } from "./roomFile";

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "peachytimer-"));
  file = path.join(dir, "nested", "rooms.json");
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("RoomFile", () => {
  it("loads nothing when there's no file yet", async () => {
    expect(await new RoomFile(file).load()).toEqual([]);
  });

  it("saves rooms and loads them back, readable by this user only", async () => {
    const store = new RoomStore(1000);
    const { room, controlToken } = store.create();
    store.apply(room.code, { type: "set-speaker", speaker: "Ann" });
    await new RoomFile(file).flush(store.exportRooms());

    expect((await stat(file)).mode & 0o777).toBe(0o600);
    const loaded = await new RoomFile(file).load();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({ controlToken, state: { code: room.code, speaker: "Ann" } });
  });

  it("coalesces scheduled saves into one write", async () => {
    const roomFile = new RoomFile(file, 20);
    let reads = 0;
    const rooms = () => {
      reads++;
      return [];
    };
    roomFile.schedule(rooms);
    roomFile.schedule(rooms);
    roomFile.schedule(rooms);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(reads).toBe(1);
    expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({ version: 1, rooms: [] });
  });

  it("sets an unreadable file aside and starts empty", async () => {
    await new RoomFile(file).flush([]);
    await writeFile(file, "{not json");
    expect(await new RoomFile(file).load()).toEqual([]);
    const names = await readdir(path.dirname(file));
    expect(names.some((n) => n.startsWith("rooms.json.unreadable-"))).toBe(true);
    expect(names).not.toContain("rooms.json");
  });

  it("fills in fields added since an older file was written", async () => {
    await new RoomFile(file).flush([]);
    const old = {
      version: 1,
      rooms: [
        {
          controlToken: "t",
          state: {
            code: "ABCDE",
            updatedAt: 1,
            status: "idle",
            history: [{ speaker: "", durationMs: 5, finishedAt: 9, qualified: true }],
          },
        },
      ],
    };
    await writeFile(file, JSON.stringify(old));
    const [room] = await new RoomFile(file).load();
    expect(room.secondTimerToken).toEqual(expect.any(String));
    expect(room.state.agenda).toEqual([]);
    expect(room.state.secondTimer.status).toBe("idle");
    expect(room.state.history[0]).toMatchObject({ contest: false, secondTimerMs: null });
  });
});
