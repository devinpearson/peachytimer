import { describe, expect, it, jest } from "@jest/globals";
import { RoomLimitError, RoomStore } from "./roomStore";

describe("RoomStore", () => {
  it("creates rooms with readable codes and finds them case-insensitively", () => {
    const store = new RoomStore(1000);
    const { room } = store.create();
    expect(room.code).toMatch(/^[A-HJKMNP-Z2-9]{5}$/);
    expect(store.get(room.code.toLowerCase())).toBe(room);
    expect(store.get("ZZZZZZ")).toBeUndefined();
  });

  it("only accepts the room's own control token", () => {
    const store = new RoomStore(1000);
    const a = store.create();
    const b = store.create();
    expect(store.canControl(a.room.code, a.controlToken)).toBe(true);
    expect(store.canControl(a.room.code, b.controlToken)).toBe(false);
    expect(store.canControl(a.room.code, "short")).toBe(false);
    expect(store.canControl("NOPE1", a.controlToken)).toBe(false);
  });

  it("emits change only when a command changes the state", () => {
    const store = new RoomStore(1000);
    const { room } = store.create();
    const listener = jest.fn();
    store.on("change", listener);
    store.apply(room.code, { type: "start" });
    store.apply(room.code, { type: "start" });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.apply("NOPE1", { type: "start" })).toBeUndefined();
  });

  it("sweeps rooms idle past the TTL, including abandoned running timers", () => {
    let now = 0;
    const store = new RoomStore(1000, { now: () => now });
    const idle = store.create();
    const abandoned = store.create();
    store.apply(abandoned.room.code, { type: "start" });
    const recent = store.create();
    const removed = jest.fn();
    store.on("removed", removed);

    now = 500;
    expect(store.sweep()).toEqual([]);
    now = 1500;
    store.apply(recent.room.code, { type: "start" });
    now = 2000;
    expect(store.sweep()).toEqual([idle.room.code, abandoned.room.code]);
    expect(removed).toHaveBeenCalledWith(abandoned.room.code);
    expect(store.get(recent.room.code)?.status).toBe("running");
    expect(store.size).toBe(1);
  });

  it("refuses new rooms once full, after sweeping out expired ones", () => {
    let now = 0;
    const store = new RoomStore(1000, { maxRooms: 2, now: () => now });
    store.create();
    store.create();
    expect(() => store.create()).toThrow(RoomLimitError);
    expect(store.size).toBe(2);

    now = 2000;
    expect(store.create().room.code).toEqual(expect.any(String));
    expect(store.size).toBe(1);
  });
});

describe("RoomStore roles and saving", () => {
  it("gives the second timer's token its own, narrower role", () => {
    const store = new RoomStore(1000);
    const { room, controlToken } = store.create();
    const second = store.secondTimerToken(room.code) ?? "";
    expect(second).toHaveLength(32);
    expect(second).not.toBe(controlToken);
    expect(store.roleFor(room.code, controlToken)).toBe("timekeeper");
    expect(store.roleFor(room.code, second)).toBe("second-timer");
    expect(store.canControl(room.code, second)).toBe(false);
    expect(store.roleFor(room.code, "nope")).toBeUndefined();
    expect(store.secondTimerToken("NOPE1")).toBeUndefined();
  });

  it("exports rooms and imports them into a fresh store, skipping codes in use", () => {
    const a = new RoomStore(1000);
    const created = a.create();
    a.apply(created.room.code, { type: "set-speaker", speaker: "Ann" });
    const listener = jest.fn();
    const b = new RoomStore(1000);
    b.on("created", listener);
    b.importRooms(a.exportRooms());
    b.importRooms(a.exportRooms());
    expect(b.size).toBe(1);
    expect(b.get(created.room.code)?.speaker).toBe("Ann");
    expect(b.canControl(created.room.code, created.controlToken)).toBe(true);
    expect(listener).not.toHaveBeenCalled();
  });

  it("announces new rooms", () => {
    const store = new RoomStore(1000);
    const listener = jest.fn();
    store.on("created", listener);
    const { room } = store.create();
    expect(listener).toHaveBeenCalledWith(room);
  });
});
