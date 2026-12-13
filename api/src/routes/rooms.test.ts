import { describe, expect, it } from "@jest/globals";
import request from "supertest";
import { createApp } from "../app";
import { RoomStore } from "../domain/roomStore";

const setup = ({ maxRooms = 100, roomsPerIpPerHour = 100, trustProxy = false as boolean | number } = {}) => {
  const store = new RoomStore(60_000, { maxRooms });
  return {
    store,
    app: createApp(store, { corsOrigins: ["http://localhost:3000"], roomsPerIpPerHour, trustProxy }),
  };
};

describe("rooms API", () => {
  it("reports health", async () => {
    const { app } = setup();
    await request(app).get("/api/health/live").expect(200, { status: "ok" });
    const ready = await request(app).get("/api/health/ready").expect(200);
    expect(ready.body).toEqual({ status: "ok", rooms: 0 });
  });

  it("lists presets", async () => {
    const res = await request(setup().app).get("/api/presets").expect(200);
    expect(res.body.presets.map((p: { id: string }) => p.id)).toContain("table-topics");
  });

  it("creates a room and fetches it without exposing the token", async () => {
    const { app } = setup();
    const created = await request(app).post("/api/rooms").send({ presetId: "evaluation" }).expect(201);
    expect(created.body.controlToken).toEqual(expect.any(String));
    expect(created.body.room.presetId).toBe("evaluation");

    const fetched = await request(app).get(`/api/rooms/${created.body.room.code}`).expect(200);
    expect(fetched.body.room.code).toBe(created.body.room.code);
    expect(JSON.stringify(fetched.body)).not.toContain(created.body.controlToken);
    expect(fetched.body.serverTime).toEqual(expect.any(Number));
  });

  it("creates a room with no body", async () => {
    const res = await request(setup().app).post("/api/rooms").expect(201);
    expect(res.body.room.presetId).toBe("speech");
  });

  it("rejects unknown presets and bad bodies", async () => {
    const { app } = setup();
    await request(app).post("/api/rooms").send({ presetId: "nope" }).expect(400);
    await request(app).post("/api/rooms").send({ presetId: 5 }).expect(400);
    await request(app)
      .post("/api/rooms")
      .set("content-type", "application/json")
      .send("{not json")
      .expect(400, { error: "Malformed JSON" });
  });

  it("404s unknown rooms and routes", async () => {
    const { app } = setup();
    await request(app).get("/api/rooms/NOPE1").expect(404);
    await request(app).post("/api/rooms/NOPE1/commands").send({ type: "start" }).expect(404);
    await request(app).get("/api/elsewhere").expect(404);
  });

  it("applies commands only with the control token", async () => {
    const { app } = setup();
    const created = await request(app).post("/api/rooms").expect(201);
    const { code } = created.body.room;
    const url = `/api/rooms/${code}/commands`;

    await request(app).post(url).send({ type: "start" }).expect(403);
    await request(app).post(url).set("authorization", "Bearer wrong").send({ type: "start" }).expect(403);

    const auth = `Bearer ${created.body.controlToken}`;
    const started = await request(app).post(url).set("authorization", auth).send({ type: "start" }).expect(200);
    expect(started.body.room.status).toBe("running");

    await request(app).post(url).set("authorization", auth).send({ type: "fly" }).expect(400);
    await request(app)
      .post(url)
      .set("authorization", auth)
      .send({ type: "set-preset", presetId: "nope" })
      .expect(400);
  });

  it("limits how many rooms one client can start", async () => {
    const { app } = setup({ roomsPerIpPerHour: 2 });
    await request(app).post("/api/rooms").expect(201);
    await request(app).post("/api/rooms").expect(201);
    const limited = await request(app).post("/api/rooms").expect(429);
    expect(limited.body.error).toMatch(/Too many rooms/);
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
    // Reading and running existing rooms is not limited.
    await request(app).get("/api/presets").expect(200);
  });

  it("counts clients by their forwarded address behind a trusted proxy", async () => {
    const { app } = setup({ roomsPerIpPerHour: 1, trustProxy: 1 });
    await request(app).post("/api/rooms").set("x-forwarded-for", "203.0.113.1").expect(201);
    await request(app).post("/api/rooms").set("x-forwarded-for", "203.0.113.1").expect(429);
    await request(app).post("/api/rooms").set("x-forwarded-for", "203.0.113.2").expect(201);
  });

  it("answers 503 when the server holds as many rooms as it allows", async () => {
    const { app } = setup({ maxRooms: 1 });
    await request(app).post("/api/rooms").expect(201);
    const full = await request(app).post("/api/rooms").expect(503);
    expect(full.body.error).toMatch(/Too many rooms are open/);
  });
});

describe("second timer link", () => {
  it("is handed out to the timekeeper only, and runs nothing but the second stopwatch", async () => {
    const { app } = setup();
    const created = await request(app).post("/api/rooms").expect(201);
    const { code } = created.body.room;
    const auth = `Bearer ${created.body.controlToken}`;

    await request(app).get(`/api/rooms/${code}/second-timer`).expect(403);
    await request(app).get("/api/rooms/NOPE1/second-timer").set("authorization", auth).expect(404);
    const link = await request(app).get(`/api/rooms/${code}/second-timer`).set("authorization", auth).expect(200);
    const second = `Bearer ${link.body.token}`;
    await request(app).get(`/api/rooms/${code}/second-timer`).set("authorization", second).expect(403);

    const url = `/api/rooms/${code}/commands`;
    const started = await request(app).post(url).set("authorization", second).send({ type: "second-start" }).expect(200);
    expect(started.body.room.secondTimer.status).toBe("running");
    const refused = await request(app).post(url).set("authorization", second).send({ type: "start" }).expect(403);
    expect(refused.body.error).toMatch(/only runs the second stopwatch/);
    await request(app).post(url).set("authorization", second).send({ type: "set-light", light: "red" }).expect(403);

    // The token never appears in what viewers can read.
    const viewed = await request(app).get(`/api/rooms/${code}`).expect(200);
    expect(JSON.stringify(viewed.body)).not.toContain(link.body.token);
  });
});
