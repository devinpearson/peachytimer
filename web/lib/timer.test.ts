import { describe, expect, it } from "vitest";
import {
  currentLight,
  disqualificationLimits,
  qualificationText,
  qualifies,
  timersDisagree,
  describeResult,
  elapsedMs,
  formatDuration,
  formatReport,
  type HistoryEntry,
  isOvertime,
  lightFor,
  parseDuration,
  type RoomState,
  timingOf,
  timingResult,
} from "./timer";

const T = { greenSec: 60, amberSec: 90, redSec: 120 };

const room = (over: Partial<RoomState> = {}): RoomState => ({
  code: "ABCDE",
  createdAt: 0,
  updatedAt: 0,
  presetId: "table-topics",
  label: "Table Topics",
  thresholds: T,
  status: "idle",
  startedAt: null,
  accumulatedMs: 0,
  manualLight: null,
  speaker: "",
  history: [],
  agenda: [],
  secondTimer: { status: "idle", startedAt: null, accumulatedMs: 0 },
  ...over,
});

describe("elapsedMs", () => {
  it("adds the running stretch to banked time", () => {
    expect(elapsedMs(room({ status: "running", startedAt: 1000, accumulatedMs: 500 }), 3000)).toBe(2500);
  });
  it("never goes backwards if the clocks disagree", () => {
    expect(elapsedMs(room({ status: "running", startedAt: 5000, accumulatedMs: 0 }), 4000)).toBe(0);
  });
  it("is the banked time while paused", () => {
    expect(elapsedMs(room({ status: "paused", accumulatedMs: 7000 }), 99_000)).toBe(7000);
  });
});

describe("lightFor and currentLight", () => {
  it.each([
    [59_999, "off"],
    [60_000, "green"],
    [90_000, "amber"],
    [120_000, "red"],
  ] as const)("%sms → %s", (ms, light) => {
    expect(lightFor(T, ms)).toBe(light);
  });

  it("prefers the manual light", () => {
    expect(currentLight(room({ manualLight: "red" }), 0)).toBe("red");
    expect(currentLight(room({ status: "paused", accumulatedMs: 95_000 }), 0)).toBe("amber");
  });
});

describe("isOvertime", () => {
  it("allows 30 seconds past red", () => {
    expect(isOvertime(T, 150_000)).toBe(false);
    expect(isOvertime(T, 150_001)).toBe(true);
  });
});

describe("formatDuration", () => {
  it.each([
    [0, "0:00"],
    [999, "0:00"],
    [61_500, "1:01"],
    [600_000, "10:00"],
    [-5, "0:00"],
  ])("%sms is %s", (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});

describe("parseDuration", () => {
  it.each([
    ["4:30", 270],
    [" 0:45 ", 45],
    ["5", 300],
    ["1.5", 90],
    ["4:60", null],
    ["abc", null],
    ["", null],
  ])("%j is %s seconds", (text, sec) => {
    expect(parseDuration(text)).toBe(sec);
  });
});

describe("timingResult and describeResult", () => {
  const at = (durationMs: number) => ({ durationMs, thresholds: T });

  it("is on time from the minimum to the maximum inclusive", () => {
    expect(timingResult(at(60_000))).toEqual({ kind: "on-time", marginMs: 0 });
    expect(timingResult(at(120_000))).toEqual({ kind: "on-time", marginMs: 0 });
    expect(describeResult(at(90_000))).toBe("On time");
  });

  it("says how far under the minimum or over the maximum", () => {
    expect(timingResult(at(48_000))).toEqual({ kind: "under", marginMs: 12_000 });
    expect(describeResult(at(48_000))).toBe("0:12 under");
    expect(describeResult(at(160_000))).toBe("0:40 over");
  });

  it("rounds a part-second margin up rather than showing 0:00", () => {
    expect(describeResult(at(120_400))).toBe("0:01 over");
    expect(describeResult(at(59_600))).toBe("0:01 under");
  });
});

describe("formatReport", () => {
  const entry = (over: Partial<HistoryEntry>): HistoryEntry => ({
    speaker: "",
    label: "Table Topics (1–2 min)",
    thresholds: T,
    durationMs: 90_000,
    finishedAt: 0,
    qualified: true,
    contest: false,
    secondTimerMs: null,
    ...over,
  });

  it("lists speeches in speaking order with their result", () => {
    // The API keeps history newest first.
    const history = [
      entry({ speaker: "Ann", durationMs: 155_000, qualified: false, finishedAt: 2 }),
      entry({ finishedAt: 1 }),
    ];
    expect(formatReport("ABCDE", history)).toBe(
      [
        "Timer's report · Room ABCDE",
        "1. (no name) · Table Topics (1–2 min) · 1:30 · on time · qualifies",
        "2. Ann · Table Topics (1–2 min) · 2:35 · 0:35 over · doesn't qualify",
      ].join("\n"),
    );
  });
});

describe("timingOf", () => {
  it("refers to a preset by id, and spells out custom times", () => {
    expect(timingOf({ presetId: "speech", label: "Prepared speech", thresholds: T })).toEqual({ presetId: "speech" });
    expect(timingOf({ presetId: null, label: "Toast", thresholds: T })).toEqual({ label: "Toast", thresholds: T });
    expect(timingOf({ label: "Logged", thresholds: T })).toEqual({ label: "Logged", thresholds: T });
  });
});

describe("contest and second timer helpers", () => {
  const entry = (over: Partial<HistoryEntry>): HistoryEntry => ({
    speaker: "Ann",
    label: "International Speech Contest (5–7 min)",
    thresholds: { greenSec: 300, amberSec: 360, redSec: 420 },
    durationMs: 449_000,
    finishedAt: 0,
    qualified: true,
    contest: true,
    secondTimerMs: null,
    ...over,
  });

  it("matches the API's 30-second rule", () => {
    expect(qualifies(T, 30_000)).toBe(true);
    expect(qualifies(T, 29_999)).toBe(false);
    expect(qualifies(T, 150_000)).toBe(true);
    expect(qualifies(T, 150_001)).toBe(false);
  });

  it("states where a contest disqualifies", () => {
    expect(disqualificationLimits({ greenSec: 300, amberSec: 360, redSec: 420 })).toBe("under 4:30 or over 7:30");
    expect(disqualificationLimits({ greenSec: 10, amberSec: 20, redSec: 30 })).toBe("under 0:00 or over 1:00");
  });

  it("says Disqualified only for contests", () => {
    expect(qualificationText(entry({}))).toBe("Yes");
    expect(qualificationText(entry({ qualified: false }))).toBe("Disqualified");
    expect(qualificationText(entry({ qualified: false, contest: false }))).toBe("No");
  });

  it("flags when the second timer's time judges the speech differently", () => {
    expect(timersDisagree(entry({}))).toBe(false);
    expect(timersDisagree(entry({ secondTimerMs: 449_500 }))).toBe(false);
    expect(timersDisagree(entry({ secondTimerMs: 451_000 }))).toBe(true);
  });

  it("puts both times and any disagreement in the report", () => {
    const report = formatReport("ABCDE", [entry({ secondTimerMs: 451_000 })]);
    expect(report).toBe(
      [
        "Timer's report · Room ABCDE",
        "1. Ann · International Speech Contest (5–7 min) · 7:29 · second timer 7:31 · 0:29 over · within limits · timers disagree: chief judge to decide",
      ].join("\n"),
    );
    expect(formatReport("ABCDE", [entry({ qualified: false, durationMs: 460_000 })])).toContain("0:40 over · disqualified");
  });
});
