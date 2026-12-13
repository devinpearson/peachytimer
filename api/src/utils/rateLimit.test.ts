import { describe, expect, it } from "@jest/globals";
import express from "express";
import request from "supertest";
import { rateLimit } from "./rateLimit";

const appWithLimit = (now: () => number) => {
  const app = express();
  app.get("/", rateLimit({ limit: 1, windowMs: 1000, message: "slow down", now }), (_req, res) => {
    res.json({ ok: true });
  });
  return app;
};

describe("rateLimit", () => {
  it("allows a client again once its window has passed", async () => {
    let now = 0;
    const app = appWithLimit(() => now);
    await request(app).get("/").expect(200);
    now = 400;
    const limited = await request(app).get("/").expect(429, { error: "slow down" });
    expect(limited.headers["retry-after"]).toBe("1");
    now = 1000;
    await request(app).get("/").expect(200);
  });
});
